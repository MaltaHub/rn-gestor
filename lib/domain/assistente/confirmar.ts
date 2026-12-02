import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole, type ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { ENVELOPE_ITEM_LABEL, listEstadoAtualByCarro } from "@/lib/domain/controle-envelopes/service";
import { situacaoEnvelope } from "@/lib/domain/controle-envelopes/rotulos";
import { PEDIDO_VAZIO } from "@/lib/domain/assistente/interpretar";
import { aplicarNaCopia } from "@/lib/domain/assistente/lote";
import {
  CARGO_ALTERA_VEICULO,
  mudancasDePreco,
  proporAlteracao,
  proporGuardarEnvelope,
  proporPendenciaFotos,
  proporPendenciaPreco,
  proporRegistroEnvelope
} from "@/lib/domain/assistente/propostas";
import {
  avisarSolicitante,
  devolverRevisao,
  pendentesDoUsuario,
  registrarRevisao,
  reivindicarRevisao,
  rotuloDosItens
} from "@/lib/domain/assistente/revisoes";
import { JANELA_GRAVACOES_MS, LIMITE_GRAVACOES, ROTULO_MOTIVO, mudaPrecoDemais, type MotivoRevisao } from "@/lib/domain/assistente/seguranca";
import { carregarLocais, carregarVeiculo, executarAcao } from "@/lib/domain/assistente/service";
import type { AcaoAssistente, PropostaAssistente, RespostaAssistente, ResultadoAssistente } from "@/lib/domain/assistente/tipos";
import type { VeiculoAssistente } from "@/lib/domain/assistente/veiculos";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;
type Contexto = { supabase: DomainSupabase; actor: ActorContext };

const MAX_PENDENTES = 10;
const DIA_MS = 24 * 60 * 60 * 1000;
const SO_VEICULO = new Set<AcaoAssistente["tipo"]>(["preco", "km", "local", "chave_reserva", "manual"]);

type Veiculos = Map<string, VeiculoAssistente>;

async function carregarVeiculos(supabase: DomainSupabase, acoes: AcaoAssistente[]): Promise<Veiculos> {
  const ids = Array.from(new Set(acoes.map((acao) => acao.carroId)));
  return new Map(await Promise.all(ids.map(async (id) => [id, await carregarVeiculo(supabase, id)] as const)));
}

function veiculoDe(veiculos: Veiculos, acao: AcaoAssistente): VeiculoAssistente {
  const veiculo = veiculos.get(acao.carroId);
  if (!veiculo) throw new ApiHttpError(404, "NOT_FOUND", "Veículo não encontrado.");
  return veiculo;
}

/** Preço que valia há 24 h (antes da 1ª mudança do período); null = não mudou. */
async function precoDe24h(supabase: DomainSupabase, tabela: "carros" | "anuncios", id: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("price_change_contexts")
    .select("old_value")
    .eq("table_name", tabela)
    .eq("row_id", id)
    .eq("column_name", tabela === "carros" ? "preco_original" : "valor_anuncio")
    .gte("created_at", new Date(Date.now() - DIA_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[RETENCAO_PRECO_FAILED]", { error });
    throw new ApiHttpError(500, "RETENCAO_PRECO_FAILED", "Falha ao conferir o histórico do preço.");
  }
  return data?.old_value ?? null;
}

async function precoPrecisaDeAprovacao(supabase: DomainSupabase, acao: AcaoAssistente, veiculo: VeiculoAssistente): Promise<boolean> {
  for (const { tabela, id, de, para } of mudancasDePreco(acao, veiculo)) {
    if (mudaPrecoDemais(para, [de, await precoDe24h(supabase, tabela, id)])) return true;
  }
  return false;
}

/** Gravações da pessoa pelo assistente nos últimos minutos, contadas na auditoria do banco. */
async function gravacoesRecentes(supabase: DomainSupabase, usuarioId: string): Promise<number> {
  const { data, error } = await supabase
    .from("log_alteracoes")
    .select("lote_id")
    .eq("autor_usuario_id", usuarioId)
    .ilike("detalhes", "%assistente%")
    .gte("data_hora", new Date(Date.now() - JANELA_GRAVACOES_MS).toISOString())
    .limit(200);
  if (error) {
    console.error("[RETENCAO_CONTAGEM_FAILED]", { error });
    throw new ApiHttpError(500, "RETENCAO_CONTAGEM_FAILED", "Falha ao conferir as alterações recentes.");
  }
  return new Set((data ?? []).map((row) => row.lote_id)).size;
}

async function motivosDeRetencao({ supabase, actor }: Contexto, acoes: AcaoAssistente[], veiculos: Veiculos): Promise<MotivoRevisao[]> {
  const motivos: MotivoRevisao[] = [];
  const precos = await Promise.all(acoes.map((acao) => precoPrecisaDeAprovacao(supabase, acao, veiculoDe(veiculos, acao))));
  if (precos.some(Boolean)) motivos.push("PRECO");
  if (actor.userId && (await gravacoesRecentes(supabase, actor.userId)) + acoes.length > LIMITE_GRAVACOES) motivos.push("SEGUIDAS");
  if (veiculos.size > 1) motivos.push("VARIOS");
  return motivos;
}

/** Refaz a proposta no servidor: o que o administrador vê nunca vem da tela de quem pediu. */
async function proporDaAcao(supabase: DomainSupabase, acao: AcaoAssistente, veiculo: VeiculoAssistente): Promise<RespostaAssistente> {
  const pedido = { ...PEDIDO_VAZIO, acao: "alterar" as const, carroId: acao.carroId, texto: acao.motivo };
  const ctx = { locais: acao.tipo === "local" ? await carregarLocais(supabase) : [], anoAtual: new Date().getFullYear() };
  const situacao = async (item: string) => {
    const atual = (await listEstadoAtualByCarro(supabase, acao.carroId)).find((row) => row.item === item);
    return atual ? situacaoEnvelope(atual) : "sem registro";
  };

  switch (acao.tipo) {
    case "preco":
      return proporAlteracao({ ...pedido, campo: "preco", valor: acao.para, alvoPreco: acao.alvo }, veiculo, ctx);
    case "km":
    case "local":
    case "chave_reserva":
    case "manual":
    case "ipva_pago":
      return proporAlteracao({ ...pedido, campo: acao.tipo, valor: acao.para }, veiculo, ctx);
    case "pendencia_preco":
      return proporPendenciaPreco(veiculo, acao.motivo);
    case "pendencia_fotos":
      return proporPendenciaFotos(veiculo, acao.motivo);
    case "pendencia_envelope":
      return proporGuardarEnvelope(
        veiculo,
        { veiculo: { carroId: veiculo.id, placa: veiculo.placa, titulo: "", detalhe: "" }, item: acao.item, itemLabel: ENVELOPE_ITEM_LABEL[acao.item], situacao: await situacao(acao.item), desde: "", usuario: null },
        acao.motivo
      );
    case "registro_envelope":
      return proporRegistroEnvelope({ ...pedido, itemEnvelope: acao.item, observacao: acao.observacao }, veiculo, await situacao(acao.item));
  }
}

/** As propostas refeitas em ordem: duas mudanças no mesmo carro partem uma da outra. */
async function refazerPropostas(supabase: DomainSupabase, acoes: AcaoAssistente[], veiculos: Veiculos): Promise<PropostaAssistente[]> {
  const copias = new Map(veiculos);
  const propostas: PropostaAssistente[] = [];
  for (const acao of acoes) {
    const veiculo = veiculoDe(copias, acao);
    const proposta = await proporDaAcao(supabase, acao, veiculo);
    if (proposta.tipo !== "proposta") {
      throw new ApiHttpError(409, "MUDOU", proposta.tipo === "mensagem" ? proposta.texto : "Esse pedido não vale mais. Peça de novo.");
    }
    propostas.push(proposta);
    copias.set(acao.carroId, aplicarNaCopia(veiculo, proposta.acao));
  }
  return propostas;
}

async function reter({ supabase, actor }: Contexto, acoes: AcaoAssistente[], veiculos: Veiculos, motivos: MotivoRevisao[]): Promise<ResultadoAssistente> {
  const itens = await refazerPropostas(supabase, acoes, veiculos);
  const semMotivo = (lista: Array<{ acao: AcaoAssistente }>) => lista.map(({ acao }) => ({ ...acao, motivo: "" }));
  // A ação guardada é a refeita agora (com o "de" atual): se mudar até a decisão, a aprovação é recusada.
  const porque = motivos.map((motivo) => ROTULO_MOTIVO[motivo].replace(/^./, (letra) => letra.toLowerCase())).join(" e ");
  const pendentes = actor.userId ? await pendentesDoUsuario(supabase, actor.userId) : [];
  if (pendentes.some((pendente) => isDeepStrictEqual(semMotivo(pendente), semMotivo(itens)))) {
    return { texto: "Esse pedido já está com o administrador. Nada foi alterado ainda.", proximo: null, retido: true };
  }
  if (pendentes.length >= MAX_PENDENTES) {
    throw new ApiHttpError(429, "MUITAS_PENDENTES", "Há pedidos demais esperando o administrador. Aguarde a decisão deles.");
  }
  await registrarRevisao(supabase, actor, { texto: acoes[0].motivo || "Pendência confirmada", motivos, itens });
  return { texto: `Enviado ao administrador para aprovação: ${porque}. Nada foi alterado ainda.`, proximo: null, retido: true };
}

/**
 * Grava uma por uma pelos serviços de sempre. Num lote, a que falhar (valor mudou no meio) não
 * derruba as outras: o texto diz o que ficou de fora. Nada gravado = erro, como numa só.
 */
async function executarAcoes(
  ctx: Contexto,
  acoes: AcaoAssistente[],
  veiculos: Veiculos,
  opcoes: { emNomeDe?: string | null } = {}
): Promise<ResultadoAssistente> {
  if (acoes.length === 1) return executarAcao(ctx, acoes[0], opcoes);
  const gravadas = new Set<string>();
  const falhas: string[] = [];
  let anuncioPendente = false;
  let primeiroErro: unknown = null;
  for (const acao of acoes) {
    const { placa } = veiculoDe(veiculos, acao);
    try {
      const resultado = await executarAcao(ctx, acao, opcoes);
      gravadas.add(placa);
      if (resultado.parcial) falhas.push(resultado.texto);
      anuncioPendente ||= resultado.proximo !== null;
    } catch (error) {
      primeiroErro ??= error;
      if (!(error instanceof ApiHttpError)) console.error("[ASSISTENTE_LOTE_FAILED]", { carroId: acao.carroId, tipo: acao.tipo, error });
      falhas.push(`${placa}: ${error instanceof ApiHttpError ? error.message : "falha ao gravar."}`);
    }
  }
  if (gravadas.size === 0) throw primeiroErro;
  const placas = Array.from(gravadas);
  return {
    texto: [
      `Pronto: ${placas.length === 1 ? placas[0] : `${placas.length} veículos (${placas.join(", ")})`}.`,
      ...(falhas.length > 0 ? ["Não gravado:", ...falhas] : []),
      ...(anuncioPendente ? ["Há anúncio diferente da tabela: está em Pendências."] : [])
    ].join("\n"),
    proximo: null,
    parcial: falhas.length > 0
  };
}

/**
 * Confirmação da pessoa: grava, ou retém para o ADMINISTRADOR. O cargo é checado antes de reter
 * (quem não pode alterar também não enfileira). Vários veículos de uma vez sempre esperam o
 * administrador; ele é quem aprova, então não retém a si mesmo.
 */
export async function confirmarAcoes(ctx: Contexto, acoes: AcaoAssistente[]): Promise<ResultadoAssistente> {
  if (acoes.length > 1 && !acoes.every(({ tipo }) => SO_VEICULO.has(tipo) || tipo === "ipva_pago")) {
    throw new ApiHttpError(400, "LOTE_INVALIDO", "Pendências e envelopes são confirmados um por vez.");
  }
  if (acoes.some(({ tipo }) => SO_VEICULO.has(tipo))) requireRole(ctx.actor, CARGO_ALTERA_VEICULO);

  const veiculos = await carregarVeiculos(ctx.supabase, acoes);
  const trocado = acoes.some((acao) => acao.tipo === "pendencia_preco" && veiculoDe(veiculos, acao).anuncio?.id !== acao.anuncioId);
  if (trocado) throw new ApiHttpError(409, "MUDOU", "Esse anúncio não é mais desse veículo. Peça de novo.");

  const motivos = ctx.actor.role === "ADMINISTRADOR" ? [] : await motivosDeRetencao(ctx, acoes, veiculos);
  return motivos.length > 0 ? reter(ctx, acoes, veiculos, motivos) : executarAcoes(ctx, acoes, veiculos);
}

/** Decisão do administrador. Aprovar executa com os valores conferidos de novo; recusar não grava nada. */
export async function decidirRevisao(ctx: Contexto, id: string, aprovar: boolean): Promise<{ texto: string }> {
  requireRole(ctx.actor, "ADMINISTRADOR");
  const { itens, solicitante, usuarioId } = await reivindicarRevisao(ctx.supabase, ctx.actor, id, aprovar ? "APROVADA" : "RECUSADA");
  const rotulo = itens.length > 0 ? rotuloDosItens(itens) : null;
  if (!aprovar) {
    await avisarSolicitante(ctx.supabase, usuarioId, "recusada", rotulo);
    return { texto: "Pedido recusado. Nada foi alterado." };
  }

  try {
    if (itens.length === 0) throw new ApiHttpError(409, "REVISAO_SEM_ACAO", "Esse pedido não tem o que executar.");
    const acoes = itens.map(({ acao }) => ({
      ...acao,
      motivo: `${acao.motivo || "pendência confirmada"} (pedido de ${solicitante?.nome ?? "usuário removido"}, aprovado)`
    }));
    const veiculos = await carregarVeiculos(ctx.supabase, acoes);
    const resultado = await executarAcoes(ctx, acoes, veiculos, { emNomeDe: solicitante?.auth_user_id ?? null });
    await avisarSolicitante(ctx.supabase, usuarioId, resultado.parcial ? "parcial" : "aprovada", rotulo);
    return { texto: resultado.texto };
  } catch (error) {
    await devolverRevisao(ctx.supabase, id);
    throw error;
  }
}
