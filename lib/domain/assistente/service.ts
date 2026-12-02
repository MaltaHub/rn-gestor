import type { SupabaseClient } from "@supabase/supabase-js";
import { describeAudit } from "@/lib/api/audit-context";
import { requireRole, type ActorContext } from "@/lib/api/auth";
import { llmDisponivel } from "@/lib/api/claude";
import { ApiHttpError } from "@/lib/api/errors";
import { hasRequiredRole } from "@/lib/domain/access";
import { confirmarPendenciaAnuncio } from "@/lib/domain/anuncios/pendencias";
import { ANUNCIO_INSIGHT_CODE } from "@/lib/domain/anuncios-insights";
import { updateAnuncio } from "@/lib/domain/anuncios/service";
import { carregarContextos } from "@/lib/domain/assistente/contextos";
import { responderCatalogo, responderDocumentos } from "@/lib/domain/assistente/documentos";
import { interpretarTexto } from "@/lib/domain/assistente/interpretar";
import { montarLote } from "@/lib/domain/assistente/lote";
import { registrarTentativa } from "@/lib/domain/assistente/revisoes";
import { TEXTO_RECUSA, mudaPrecoDemais } from "@/lib/domain/assistente/seguranca";
import {
  CARGO_ALTERA_VEICULO,
  TEXTO_AJUDA,
  mudancasDePreco,
  cargoPermite,
  localizar,
  proporAlteracao,
  proporGuardarEnvelope,
  proporPendenciaFotos,
  proporPendenciaPreco,
  proporRegistroEnvelope,
  textoPendencias
} from "@/lib/domain/assistente/propostas";
import type {
  AcaoAssistente,
  DesfazerPendencia,
  EstadoAssistente,
  Pedido,
  PendenciasAssistente,
  PropostaAssistente,
  RespostaAssistente,
  ResultadoAssistente,
  VeiculoResumo
} from "@/lib/domain/assistente/tipos";
import { encontrarVeiculos, resumoVeiculo, temDescricao, type VeiculoAssistente } from "@/lib/domain/assistente/veiculos";
import { isEstadoVendaDisponivel, updateCarro } from "@/lib/domain/carros/service";
import { guardadoLabel, situacaoEnvelope } from "@/lib/domain/controle-envelopes/rotulos";
import {
  ENVELOPE_ITEM_LABEL,
  ENVELOPE_ITEMS,
  listEnvelopesRecentes,
  listEstadoAtualByCarro,
  registrarPosse,
  type EnvelopeRow
} from "@/lib/domain/controle-envelopes/service";
import { syncTemFotosForCar } from "@/lib/domain/file-automations/service";
import { lerTodas } from "@/lib/domain/ler-todas";
import { isValidPlaca, normalizePlaca } from "@/lib/domain/veiculo/identificacao";
import { confirmarIpvaPago } from "@/lib/domain/vendedor/service";
import { formatBRL } from "@/lib/domain/venda-documentos/formato";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;
type Contexto = { supabase: DomainSupabase; actor: ActorContext };

const MAX_ENVELOPES = 200;
/** Vai para os detalhes da auditoria: é por ela que se contam as gravações seguidas. */
const ORIGEM = "pelo assistente";
const SELECT_VEICULO =
  "id, placa, cor, ano_fab, ano_mod, hodometro, preco_original, local, estado_venda, proposito, em_estoque, tem_chave_r, tem_manual, ano_ipva_pago, tirou_fotos, modelos(modelo), anuncios(id, valor_anuncio)";

type VeiculoRow = {
  id: string;
  placa: string;
  cor: string | null;
  ano_fab: number | null;
  ano_mod: number | null;
  hodometro: number | null;
  preco_original: number | null;
  local: string | null;
  estado_venda: string;
  proposito: string;
  em_estoque: boolean;
  tem_chave_r: boolean | null;
  tem_manual: boolean | null;
  ano_ipva_pago: number | null;
  tirou_fotos: boolean;
  modelos: { modelo: string | null } | null;
  anuncios: { id: string; valor_anuncio: number | null } | null;
};

function toVeiculo(row: VeiculoRow): VeiculoAssistente {
  return {
    id: row.id,
    placa: row.placa,
    modelo: row.modelos?.modelo ?? null,
    cor: row.cor,
    anoFab: row.ano_fab,
    anoMod: row.ano_mod,
    km: row.hodometro,
    preco: row.preco_original,
    local: row.local,
    chaveReserva: row.tem_chave_r,
    manual: row.tem_manual,
    anoIpvaPago: row.ano_ipva_pago,
    temFotos: row.tirou_fotos,
    estadoVenda: row.estado_venda,
    vitrine: row.em_estoque && row.proposito === "VENDA" && isEstadoVendaDisponivel(row.estado_venda),
    anuncio: row.anuncios ? { id: row.anuncios.id, valor: row.anuncios.valor_anuncio } : null
  };
}

async function carregarEstoque(supabase: DomainSupabase): Promise<VeiculoAssistente[]> {
  const rows = await lerTodas<VeiculoRow>("ASSISTENTE_ESTOQUE_FAILED", (de, ate) =>
    supabase.from("carros").select(SELECT_VEICULO).eq("em_estoque", true).order("id").range(de, ate)
  );
  return rows.map(toVeiculo);
}

export async function carregarVeiculo(supabase: DomainSupabase, carroId: string): Promise<VeiculoAssistente> {
  const { data, error } = await supabase.from("carros").select(SELECT_VEICULO).eq("id", carroId).maybeSingle();
  if (error) {
    console.error("[ASSISTENTE_VEICULO_FAILED]", { carroId, error });
    throw new ApiHttpError(500, "ASSISTENTE_VEICULO_FAILED", "Falha ao carregar o veículo.");
  }
  if (!data) throw new ApiHttpError(404, "NOT_FOUND", "Veículo não encontrado.");
  return toVeiculo(data as unknown as VeiculoRow);
}

/** Pendências + os veículos delas (o envelope pode ser de veículo que já saiu do estoque). */
type QuadroPendencias = { pendencias: PendenciasAssistente; estoque: VeiculoAssistente[]; porId: Map<string, VeiculoAssistente> };

async function carregarPendencias(supabase: DomainSupabase): Promise<QuadroPendencias> {
  const [estoque, insights, envelopes] = await Promise.all([
    carregarEstoque(supabase),
    supabase.from("anuncios_operational_insights").select("anuncio_id, carro_id").eq("insight_code", ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO),
    listEnvelopesRecentes(supabase, MAX_ENVELOPES)
  ]);
  if (insights.error) {
    console.error("[ASSISTENTE_PENDENCIAS_FAILED]", { error: insights.error });
    throw new ApiHttpError(500, "ASSISTENTE_PENDENCIAS_FAILED", "Falha ao carregar as pendências.");
  }

  const porId = new Map(estoque.map((veiculo) => [veiculo.id, veiculo]));
  const fora = Array.from(new Set(envelopes.map((row) => row.carro_id).filter((id) => !porId.has(id))));
  if (fora.length > 0) {
    const { data, error } = await supabase.from("carros").select(SELECT_VEICULO).in("id", fora);
    if (error) {
      console.error("[ASSISTENTE_PENDENCIAS_FAILED]", { error });
      throw new ApiHttpError(500, "ASSISTENTE_PENDENCIAS_FAILED", "Falha ao carregar as pendências.");
    }
    for (const row of (data ?? []) as unknown as VeiculoRow[]) porId.set(row.id, toVeiculo(row));
  }

  const pendentes = new Set((insights.data ?? []).map((row) => row.carro_id));
  const divergentes = estoque.filter((veiculo) => veiculo.anuncio && pendentes.has(veiculo.id));
  const contextos = await carregarContextos(supabase, divergentes);
  const precos = divergentes.flatMap((veiculo) =>
    veiculo.anuncio
      ? [
          {
            veiculo: resumoVeiculo(veiculo),
            anuncioId: veiculo.anuncio.id,
            de: veiculo.anuncio.valor,
            para: veiculo.preco,
            contextos: contextos.get(veiculo.id) ?? []
          }
        ]
      : []
  );
  const fotos = estoque.filter((veiculo) => veiculo.vitrine && !veiculo.temFotos).map((veiculo) => ({ veiculo: resumoVeiculo(veiculo) }));
  return {
    pendencias: { precos, fotos, envelopes: envelopes.flatMap((row) => toEnvelope(row, porId)) },
    estoque,
    porId
  };
}

function toEnvelope(row: EnvelopeRow, porId: Map<string, VeiculoAssistente>): PendenciasAssistente["envelopes"] {
  const veiculo = porId.get(row.carro_id);
  const item = ENVELOPE_ITEMS.find((entrada) => entrada === row.item);
  if (!veiculo || !item) return [];
  return [
    {
      veiculo: resumoVeiculo(veiculo),
      item,
      itemLabel: ENVELOPE_ITEM_LABEL[item],
      situacao: situacaoEnvelope(row),
      desde: row.retirado_em,
      usuario: row.usuario_nome
    }
  ];
}

export async function estadoAssistente({ supabase, actor }: Contexto): Promise<EstadoAssistente> {
  const { pendencias } = await carregarPendencias(supabase);
  return { iaDisponivel: llmDisponivel(), podeAlterarVeiculo: hasRequiredRole(actor.role, CARGO_ALTERA_VEICULO), pendencias };
}

export async function carregarLocais(supabase: DomainSupabase): Promise<string[]> {
  const { data, error } = await supabase.from("lookup_locations").select("code").eq("is_active", true).order("sort_order");
  if (error) {
    console.error("[ASSISTENTE_LOCAIS_FAILED]", { error });
    throw new ApiHttpError(500, "ASSISTENTE_LOCAIS_FAILED", "Falha ao carregar os locais.");
  }
  return (data ?? []).map((row) => row.code);
}

/** Texto digitado. A IA só entra se as regras simples não entenderem. */
export async function responderTexto(ctx: Contexto, texto: string): Promise<RespostaAssistente> {
  const pedido = await interpretarTexto(texto, ctx.actor.userId);
  if (pedido === "manipulacao") {
    await registrarTentativa(ctx.supabase, ctx.actor, texto);
    return { tipo: "mensagem", texto: TEXTO_RECUSA, semPedido: true };
  }
  if (pedido) return responderPedido(ctx, pedido);
  return {
    tipo: "mensagem",
    semPedido: true,
    texto: llmDisponivel()
      ? `Não entendi esse pedido.\n\n${TEXTO_AJUDA}`
      : "Os pedidos por texto ainda não estão ligados (falta a chave da IA). As pendências acima funcionam normalmente."
  };
}

/** Pedido já estruturado (da IA ou do botão que a pessoa tocou). Nunca grava. */
export async function responderPedido({ supabase, actor }: Contexto, pedido: Pedido): Promise<RespostaAssistente> {
  if (pedido.acao === "ajuda") return { tipo: "mensagem", texto: TEXTO_AJUDA, semPedido: true };

  if (pedido.acao === "alterar" || pedido.acao === "varios") {
    const alteracoes = pedido.acao === "varios" ? pedido.itens : [pedido];
    if (alteracoes.length === 0) {
      return { tipo: "mensagem", texto: "Uma coisa por vez, por favor: alterar veículos, confirmar uma pendência ou trazer um documento. Qual é a primeira?" };
    }
    if (!alteracoes.every((item) => cargoPermite(item, actor.role))) {
      return { tipo: "mensagem", texto: "Seu cargo não altera dados do veículo. Peça a um secretário, gerente ou administrador; as pendências você pode confirmar." };
    }
    const [estoque, locais] = await Promise.all([
      carregarEstoque(supabase),
      alteracoes.some((item) => item.campo === "local") ? carregarLocais(supabase) : []
    ]);
    const ctx = { locais, anoAtual: new Date().getFullYear() };
    if (pedido.acao === "varios") return avisarRetencaoDoLote(montarLote(pedido, estoque, ctx), estoque, actor);
    const achado = localizar(pedido, estoque);
    if ("resposta" in achado) return achado.resposta;
    return avisarRetencao(proporAlteracao(pedido, achado.veiculo, ctx), achado.veiculo, actor);
  }

  if (pedido.acao === "documentos") return responderPedidoDeDocumento({ supabase, actor }, pedido);

  const quadro = await carregarPendencias(supabase);
  if (pedido.acao === "pendencias") return listarPendencias(pedido, quadro);

  if (pedido.acao === "registrar_envelope") {
    const achado = localizar(pedido, Array.from(quadro.porId.values()));
    if ("resposta" in achado) return achado.resposta;
    const atual = (await listEstadoAtualByCarro(supabase, achado.veiculo.id)).find((row) => row.item === pedido.itemEnvelope);
    return proporRegistroEnvelope(pedido, achado.veiculo, atual ? situacaoEnvelope(atual) : "sem registro");
  }

  const resposta = responderConfirmacao(pedido, quadro);
  const veiculo = resposta.tipo === "proposta" ? quadro.porId.get(resposta.veiculo.carroId) : undefined;
  return veiculo ? avisarRetencao(resposta, veiculo, actor) : resposta;
}

/** Documento vale também para veículo que já saiu do estoque, pela placa. */
async function responderPedidoDeDocumento(ctx: Contexto, pedido: Pedido): Promise<RespostaAssistente> {
  const documento = pedido.documento ?? "todos";
  if (documento === "catalogo") return responderCatalogo(ctx.actor);
  if (pedido.carroId) return responderDocumentos(ctx, await carregarVeiculo(ctx.supabase, pedido.carroId), documento);

  const placa = pedido.veiculo.placa ? normalizePlaca(pedido.veiculo.placa) : "";
  if (isValidPlaca(placa)) {
    const { data, error } = await ctx.supabase.from("carros").select(SELECT_VEICULO).eq("placa", placa).limit(1).maybeSingle();
    if (error) console.error("[ASSISTENTE_PLACA_FAILED]", { error });
    if (data) return responderDocumentos(ctx, toVeiculo(data as unknown as VeiculoRow), documento);
  }
  const achado = localizar(pedido, await carregarEstoque(ctx.supabase));
  return "resposta" in achado ? achado.resposta : responderDocumentos(ctx, achado.veiculo, documento);
}

/** Só avisa antes: quem retém de verdade é `confirmarAcoes`. */
function avisarRetencao(resposta: RespostaAssistente, veiculo: VeiculoAssistente, actor: ActorContext): RespostaAssistente {
  if (resposta.tipo !== "proposta" || actor.role === "ADMINISTRADOR") return resposta;
  if (!mudancasDePreco(resposta.acao, veiculo).some(({ de, para }) => mudaPrecoDemais(para, [de]))) return resposta;
  return {
    ...resposta,
    avisos: [...resposta.avisos, "Muda mais de R$ 5.000: só vale depois que o administrador aprovar."],
    confirmar: "Enviar para aprovação"
  };
}

function avisarRetencaoDoLote(resposta: RespostaAssistente, estoque: VeiculoAssistente[], actor: ActorContext): RespostaAssistente {
  const avisar = (proposta: PropostaAssistente): PropostaAssistente => {
    const veiculo = estoque.find((item) => item.id === proposta.veiculo.carroId);
    const avisada = veiculo ? avisarRetencao(proposta, veiculo, actor) : proposta;
    return avisada.tipo === "proposta" ? avisada : proposta;
  };
  if (resposta.tipo === "proposta") return avisar(resposta);
  if (resposta.tipo !== "lote") return resposta;
  const itens = resposta.itens.map(avisar);
  if (actor.role === "ADMINISTRADOR" || new Set(itens.map((item) => item.veiculo.carroId)).size === 1) return { ...resposta, itens };
  return {
    ...resposta,
    itens,
    avisos: [...resposta.avisos, "Vários veículos de uma vez: só vale depois que o administrador aprovar."],
    confirmar: "Enviar para aprovação"
  };
}

function responderConfirmacao(pedido: Pedido, { pendencias, porId }: QuadroPendencias): RespostaAssistente {
  const candidatos = (resumos: VeiculoResumo[]) =>
    Array.from(new Set(resumos.map((resumo) => resumo.carroId))).flatMap((id) => porId.get(id) ?? []);

  if (pedido.pendencia === "preco_anuncio") {
    const achado = localizar(pedido, candidatos(pendencias.precos.map((item) => item.veiculo)), "nas pendências de preço");
    if ("resposta" in achado) return achado.resposta;
    const pendencia = pendencias.precos.find((item) => item.veiculo.carroId === achado.veiculo.id);
    return proporPendenciaPreco(achado.veiculo, pedido.texto, pendencia?.contextos);
  }
  if (pedido.pendencia === "fotos") {
    const achado = localizar(pedido, candidatos(pendencias.fotos.map((item) => item.veiculo)), "nas pendências de fotos");
    return "resposta" in achado ? achado.resposta : proporPendenciaFotos(achado.veiculo, pedido.texto);
  }
  if (pedido.pendencia === "envelope") {
    const abertos = pendencias.envelopes.filter((item) => !pedido.itemEnvelope || item.item === pedido.itemEnvelope);
    const achado = localizar(pedido, candidatos(abertos.map((item) => item.veiculo)), "nas pendências de envelope");
    if ("resposta" in achado) return achado.resposta;
    const doVeiculo = abertos.filter((item) => item.veiculo.carroId === achado.veiculo.id);
    if (doVeiculo.length === 1) return proporGuardarEnvelope(achado.veiculo, doVeiculo[0], pedido.texto);
    return {
      tipo: "escolher",
      texto: `${achado.veiculo.placa}: qual item voltou?`,
      opcoes: doVeiculo.map((item) => ({
        label: item.itemLabel,
        detalhe: item.situacao,
        pedido: { ...pedido, carroId: achado.veiculo.id, itemEnvelope: item.item }
      }))
    };
  }
  return { tipo: "mensagem", texto: "Qual pendência: preço do anúncio, fotos ou envelope?" };
}

function listarPendencias(pedido: Pedido, { pendencias, porId }: QuadroPendencias): RespostaAssistente {
  let filtradas = pendencias;
  if (temDescricao(pedido.veiculo)) {
    const todos = Array.from(porId.values());
    const ids = new Set(encontrarVeiculos(pedido.veiculo, todos).veiculos.map((veiculo) => veiculo.id));
    const doPedido = <T extends { veiculo: VeiculoResumo }>(itens: T[]) => itens.filter((item) => ids.has(item.veiculo.carroId));
    filtradas = { precos: doPedido(pendencias.precos), fotos: doPedido(pendencias.fotos), envelopes: doPedido(pendencias.envelopes) };
  }
  const so = (tipo: Pedido["pendencia"]) => !pedido.pendencia || pedido.pendencia === tipo;
  filtradas = {
    precos: so("preco_anuncio") ? filtradas.precos : [],
    fotos: so("fotos") ? filtradas.fotos : [],
    envelopes: so("envelope") ? filtradas.envelopes : []
  };
  return { tipo: "pendencias", texto: textoPendencias(filtradas), pendencias: filtradas };
}

function exigirIgual(atual: unknown, visto: unknown) {
  if (atual !== visto) {
    throw new ApiHttpError(409, "MUDOU", "Alguém mudou esse dado enquanto você confirmava. Peça de novo para ver o valor atual.");
  }
}

const motivoDe = (acao: AcaoAssistente) => `Assistente: ${acao.motivo || "pendência confirmada"}`;

/**
 * Revalida cargo e valores e grava pelos serviços de sempre. Quem decide se grava ou retém é
 * `confirmarAcoes`. `emNomeDe`: quem pediu, quando é o administrador que aprova (registro de envelope).
 */
export async function executarAcao(ctx: Contexto, acao: AcaoAssistente, { emNomeDe = null }: { emNomeDe?: string | null } = {}): Promise<ResultadoAssistente> {
  const { supabase, actor } = ctx;
  const feito = (texto: string, proximo: RespostaAssistente | null = null): ResultadoAssistente => ({ texto, proximo });
  const confirmada = (texto: string, desfazer: DesfazerPendencia): ResultadoAssistente => ({ texto, proximo: null, desfazer });

  switch (acao.tipo) {
    case "preco":
      requireRole(actor, CARGO_ALTERA_VEICULO);
      return alterarPreco(ctx, acao);

    case "km":
    case "local":
    case "chave_reserva":
    case "manual": {
      requireRole(actor, CARGO_ALTERA_VEICULO);
      const veiculo = await carregarVeiculo(supabase, acao.carroId);
      const atual = { km: veiculo.km, local: veiculo.local, chave_reserva: veiculo.chaveReserva, manual: veiculo.manual }[acao.tipo];
      exigirIgual(atual, acao.de);
      if (acao.tipo === "local" && !(await carregarLocais(supabase)).includes(acao.para)) {
        throw new ApiHttpError(400, "LOCAL_INVALIDO", "Esse local não existe no cadastro.");
      }
      describeAudit(motivoDe(acao));
      await updateCarro({ supabase, actor, id: veiculo.id, patch: patchDoVeiculo(acao) });
      return feito(`Pronto: ${veiculo.placa} atualizado.`);
    }

    case "ipva_pago": {
      const { anoIpvaPago } = await confirmarIpvaPago(supabase, acao.carroId, acao.para, ORIGEM);
      return feito(`Pronto: IPVA pago até ${anoIpvaPago}.`);
    }

    case "pendencia_preco": {
      const { valorNovo } = await confirmarPendenciaAnuncio({
        supabase,
        actor,
        anuncioId: acao.anuncioId,
        code: ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO,
        precoEsperado: acao.para,
        origem: ORIGEM
      });
      return confirmada(
        valorNovo == null ? "Pendência confirmada." : `Pendência confirmada: o anúncio agora está com ${formatBRL(valorNovo)}.`,
        { tipo: "pendencia_preco", carroId: acao.carroId, anuncioId: acao.anuncioId }
      );
    }

    case "pendencia_fotos": {
      describeAudit(motivoDe(acao));
      const temFotos = await syncTemFotosForCar(supabase, acao.carroId);
      return feito(
        temFotos
          ? "Pronto: as fotos estão na pasta e a pendência saiu."
          : "A pasta de fotos ainda está vazia. Assim que as fotos entrarem em Arquivos, a pendência sai sozinha."
      );
    }

    case "pendencia_envelope": {
      await registrarPosse(supabase, actor, { carro_id: acao.carroId, item: acao.item, posse: "no_envelope" }, ORIGEM);
      return confirmada(`Pendência confirmada: ${ENVELOPE_ITEM_LABEL[acao.item].toLowerCase()} ${guardadoLabel(acao.item).toLowerCase()}.`, {
        tipo: "pendencia_envelope",
        carroId: acao.carroId,
        item: acao.item
      });
    }

    case "registro_envelope": {
      await registrarPosse(
        supabase,
        actor,
        { carro_id: acao.carroId, item: acao.item, posse: "com_usuario", observacao: acao.observacao, ...(emNomeDe ? { usuario_auth_user_id: emNomeDe } : {}) },
        ORIGEM
      );
      return feito(`Registrado: ${ENVELOPE_ITEM_LABEL[acao.item].toLowerCase()}, ${acao.observacao}.`);
    }
  }
}

function patchDoVeiculo(acao: Extract<AcaoAssistente, { tipo: "km" | "local" | "chave_reserva" | "manual" }>) {
  switch (acao.tipo) {
    case "km":
      return { hodometro: acao.para };
    case "local":
      return { local: acao.para };
    case "chave_reserva":
      return { tem_chave_r: acao.para };
    case "manual":
      return { tem_manual: acao.para };
  }
}

async function alterarPreco({ supabase, actor }: Contexto, acao: Extract<AcaoAssistente, { tipo: "preco" }>): Promise<ResultadoAssistente> {
  const veiculo = await carregarVeiculo(supabase, acao.carroId);
  exigirIgual(veiculo.preco, acao.de.tabela);
  exigirIgual(veiculo.anuncio?.valor ?? null, acao.de.anuncio);
  if (acao.alvo !== "tabela" && !veiculo.anuncio) throw new ApiHttpError(409, "SEM_ANUNCIO", "O veículo não tem anúncio cadastrado.");

  const motivo = motivoDe(acao);
  describeAudit(motivo);
  const feitos: string[] = [];
  if (acao.alvo !== "anuncio" && veiculo.preco !== acao.para) {
    await updateCarro({ supabase, actor, id: veiculo.id, patch: { preco_original: acao.para }, priceChangeContext: motivo });
    feitos.push("tabela");
  }
  if (acao.alvo !== "tabela" && veiculo.anuncio && veiculo.anuncio.valor !== acao.para) {
    try {
      await updateAnuncio({ supabase, actor, id: veiculo.anuncio.id, patch: { valor_anuncio: acao.para }, priceChangeContext: motivo });
      feitos.push("anúncio");
    } catch (error) {
      if (feitos.length === 0) throw error;
      console.error("[ASSISTENTE_ANUNCIO_FAILED]", { anuncioId: veiculo.anuncio.id, error });
      return {
        texto: `A tabela do ${veiculo.placa} mudou para ${formatBRL(acao.para)}, mas o anúncio NÃO foi gravado. Confirme a pendência para tentar de novo.`,
        parcial: true,
        proximo: await lembreteDoAnuncio(supabase, acao)
      };
    }
  }
  return {
    texto: feitos.length > 0 ? `Pronto: ${veiculo.placa} com ${formatBRL(acao.para)} (${feitos.join(" e ")}).` : `Nada a mudar: ${veiculo.placa} já estava com esse preço.`,
    // Só o anúncio mudou de propósito: lembrar de igualar à tabela seria desfazer o pedido.
    proximo: acao.alvo === "anuncio" ? null : await lembreteDoAnuncio(supabase, acao)
  };
}

/** Anúncio diferente da tabela depois da mudança: lembra e já deixa a confirmação pronta. */
async function lembreteDoAnuncio(supabase: DomainSupabase, acao: AcaoAssistente): Promise<RespostaAssistente | null> {
  const veiculo = await carregarVeiculo(supabase, acao.carroId);
  if (!veiculo.anuncio || veiculo.anuncio.valor === veiculo.preco) return null;
  const lembrete = proporPendenciaPreco(veiculo, "Lembrete: anúncio diferente da tabela");
  if (lembrete.tipo !== "proposta") return null;
  return { ...lembrete, texto: "Lembrete: o anúncio ficou diferente da tabela. Quando trocar o preço no anúncio de verdade, confirme aqui:" };
}
