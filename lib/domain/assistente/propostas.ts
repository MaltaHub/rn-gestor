import { hasRequiredRole, type AppRole } from "@/lib/domain/access";
import type { AcaoAssistente, ContextoPreco, LinhaProposta, Pedido, PendenciasAssistente, PropostaAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";
import { encontrarVeiculos, resumoVeiculo, temDescricao, type VeiculoAssistente } from "@/lib/domain/assistente/veiculos";
import { ENVELOPE_ITEM_LABEL } from "@/lib/domain/controle-envelopes/service";
import { guardadoLabel } from "@/lib/domain/controle-envelopes/rotulos";
import { formatBRL, formatKm } from "@/lib/domain/venda-documentos/formato";
import { normalizarTexto } from "@/lib/domain/whatsapp/interpretar";

/** Cargo que já altera veículo e anúncio nas telas de sempre: o assistente não abre atalho. */
export const CARGO_ALTERA_VEICULO: AppRole = "SECRETARIO";

const PRECO_MIN = 1_000;
const PRECO_MAX = 5_000_000;
const KM_MAX = 1_000_000;
/** Mudança de preço maior que isto ganha um aviso na proposta. */
const VARIACAO_AVISO = 0.15;

export const TEXTO_AJUDA = [
  "Altero dados dos veículos, sempre mostrando o antes e o depois para você confirmar:",
  "• Preço de tabela e/ou do anúncio: “altere o ônix preto 30km para 40.990”",
  "• KM, local, chave reserva, manual e IPVA pago: “o HB20 ABC1D23 foi para o Galpão”",
  "• Vários de uma vez, com a aprovação do administrador: “ABC1D23 e DEF4G56 foram para o Galpão”, “todos os gols brancos na Loja 1”",
  "Cuido das pendências: “já troquei o anúncio do argo branco”, “a chave reserva da toro está com o despachante”, “pendências”.",
  "E trago documentos e links: “CRLV ABC1D23”, “laudo da toro preta”, “link das fotos do onix”, “catálogo”."
].join("\n");

const mensagem = (texto: string): RespostaAssistente => ({ tipo: "mensagem", texto });
const reais = (valor: number | null) => formatBRL(valor) ?? "vazio";
const simNao = (valor: boolean | null) => (valor == null ? "vazio" : valor ? "sim" : "não");

export type ContextoProposta = { locais: string[]; anoAtual: number };

/** Acha o veículo do pedido entre os candidatos ou devolve a pergunta que falta. */
export function localizar(pedido: Pedido, candidatos: VeiculoAssistente[], onde = "no estoque"): { veiculo: VeiculoAssistente } | { resposta: RespostaAssistente } {
  if (pedido.carroId) {
    const veiculo = candidatos.find((item) => item.id === pedido.carroId);
    return veiculo ? { veiculo } : { resposta: mensagem(`Esse veículo não está mais ${onde}.`) };
  }
  if (!temDescricao(pedido.veiculo)) {
    return { resposta: mensagem("De qual veículo? Diga o modelo, a cor, o KM ou a placa.") };
  }
  const { exato, veiculos, total } = encontrarVeiculos(pedido.veiculo, candidatos);
  if (veiculos.length === 0) return { resposta: mensagem(`Não achei esse veículo ${onde}. Confira o modelo ou diga a placa.`) };
  if (exato && veiculos.length === 1) return { veiculo: veiculos[0] };
  const mais = total > veiculos.length ? ` Mostro ${veiculos.length} de ${total}; com a placa ou o KM eu acho direto.` : "";
  return {
    resposta: {
      tipo: "escolher",
      texto: (exato ? "Qual destes?" : "Não achei exatamente esse. É algum destes?") + mais,
      opcoes: veiculos.map((veiculo) => {
        const resumo = resumoVeiculo(veiculo);
        return { label: `${resumo.placa} · ${resumo.titulo}`, detalhe: resumo.detalhe, pedido: { ...pedido, carroId: veiculo.id } };
      })
    }
  };
}

function proposta(
  veiculo: VeiculoAssistente,
  dados: Omit<PropostaAssistente, "tipo" | "veiculo" | "avisos" | "confirmar" | "texto"> & Partial<Pick<PropostaAssistente, "avisos" | "confirmar" | "texto">>
): PropostaAssistente {
  return { tipo: "proposta", texto: "Confira antes de confirmar:", avisos: [], confirmar: "Confirmar", ...dados, veiculo: resumoVeiculo(veiculo) };
}

function avisoDeVariacao(rotulo: string, de: number | null, para: number): string[] {
  if (!de) return [];
  const variacao = (para - de) / de;
  if (Math.abs(variacao) < VARIACAO_AVISO) return [];
  return [`${rotulo} ${variacao > 0 ? "sobe" : "cai"} ${Math.round(Math.abs(variacao) * 100)}%. Confira o valor.`];
}

/** Preço: a loja tem o de tabela e o do anúncio. Sem dizer qual, o assistente PERGUNTA. */
type MudancaPreco = { tabela: "carros" | "anuncios"; id: string; de: number | null; para: number };

/** Preços que a ação muda, com o valor atual. Vazio = a ação não mexe em preço. */
export function mudancasDePreco(acao: AcaoAssistente, veiculo: VeiculoAssistente): MudancaPreco[] {
  if (acao.tipo !== "preco" && acao.tipo !== "pendencia_preco") return [];
  const para = acao.tipo === "preco" ? acao.para : veiculo.preco;
  if (para == null) return [];
  const mudancas: MudancaPreco[] = [];
  if (acao.tipo === "preco" && acao.alvo !== "anuncio") mudancas.push({ tabela: "carros", id: veiculo.id, de: veiculo.preco, para });
  if (veiculo.anuncio && (acao.tipo === "pendencia_preco" || acao.alvo !== "tabela")) {
    mudancas.push({ tabela: "anuncios", id: veiculo.anuncio.id, de: veiculo.anuncio.valor, para });
  }
  return mudancas;
}

function proporPreco(pedido: Pedido, veiculo: VeiculoAssistente): RespostaAssistente {
  const para = pedido.valor;
  if (typeof para !== "number") return mensagem("Qual o valor final? Ex.: “para 40.990”.");
  if (para < PRECO_MIN || para > PRECO_MAX) return mensagem(`${reais(para)} não parece preço de veículo. Diga o valor completo, ex.: 40.990.`);

  const { anuncio } = veiculo;
  if (pedido.alvoPreco === "anuncio" && !anuncio) return mensagem(`O veículo ${veiculo.placa} não tem anúncio cadastrado; só dá para mudar o preço de tabela.`);
  const alvo = anuncio ? pedido.alvoPreco : "tabela";
  if (!alvo) {
    const opcao = (alvoPreco: "ambos" | "tabela" | "anuncio", label: string, detalhe: string) => ({
      label,
      detalhe,
      pedido: { ...pedido, carroId: veiculo.id, alvoPreco }
    });
    return {
      tipo: "escolher",
      texto: `${veiculo.placa}: ${reais(para)} é o preço de tabela, do anúncio ou os dois? Hoje: tabela ${reais(veiculo.preco)}, anúncio ${reais(anuncio?.valor ?? null)}.`,
      opcoes: [
        opcao("ambos", "Tabela e anúncio", "O anúncio na internet já está (ou vai ficar agora) com esse valor"),
        opcao("tabela", "Só a tabela", "O anúncio fica como pendência até alguém trocar e confirmar"),
        opcao("anuncio", "Só o anúncio", "A tabela não muda")
      ]
    };
  }

  const linhas: LinhaProposta[] = [];
  const avisos: string[] = [];
  if (alvo !== "anuncio" && veiculo.preco !== para) {
    linhas.push({ rotulo: "Preço de tabela", de: reais(veiculo.preco), para: reais(para) });
    avisos.push(...avisoDeVariacao("A tabela", veiculo.preco, para));
  }
  if (alvo !== "tabela" && anuncio && anuncio.valor !== para) {
    linhas.push({ rotulo: "Preço do anúncio", de: reais(anuncio.valor), para: reais(para) });
    avisos.push(...avisoDeVariacao("O anúncio", anuncio.valor, para));
  }
  if (linhas.length === 0) return mensagem(`Nada a mudar: ${veiculo.placa} já está com ${reais(para)}.`);
  if (alvo === "anuncio" && veiculo.preco !== para) avisos.push(`O anúncio fica diferente da tabela (${reais(veiculo.preco)}) e vira pendência.`);
  if (alvo === "tabela" && anuncio && anuncio.valor !== para) avisos.push(`O anúncio continua com ${reais(anuncio.valor)} e vira pendência.`);
  return proposta(veiculo, {
    linhas,
    avisos,
    acao: {
      tipo: "preco",
      carroId: veiculo.id,
      motivo: pedido.texto,
      alvo,
      para,
      de: { tabela: veiculo.preco, anuncio: anuncio?.valor ?? null }
    }
  });
}

/** Alteração de um dado do veículo já localizado. */
export function proporAlteracao(pedido: Pedido, veiculo: VeiculoAssistente, ctx: ContextoProposta): RespostaAssistente {
  const base = { carroId: veiculo.id, motivo: pedido.texto };
  const { valor } = pedido;
  const jaEsta = (rotulo: string) => mensagem(`Nada a mudar: ${rotulo} do ${veiculo.placa} já está assim.`);

  switch (pedido.campo) {
    case "preco":
      return proporPreco(pedido, veiculo);

    case "km": {
      if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0 || valor > KM_MAX) return mensagem("Qual o KM novo? Ex.: “KM do ABC1D23 para 45.300”.");
      if (veiculo.km === valor) return jaEsta("o KM");
      return proposta(veiculo, {
        linhas: [{ rotulo: "KM", de: formatKm(veiculo.km) ?? "vazio", para: formatKm(valor) ?? "" }],
        avisos: veiculo.km != null && valor < veiculo.km ? ["O KM novo é MENOR que o atual. Confira."] : [],
        acao: { ...base, tipo: "km", para: valor, de: veiculo.km }
      });
    }

    case "local": {
      const dito = typeof valor === "string" ? normalizarTexto(valor) : "";
      const local = ctx.locais.find((item) => normalizarTexto(item) === dito);
      if (!local) return mensagem(`Para qual local? Os cadastrados são: ${ctx.locais.join(", ")}.`);
      if (veiculo.local === local) return jaEsta("o local");
      return proposta(veiculo, {
        linhas: [{ rotulo: "Local", de: veiculo.local ?? "vazio", para: local }],
        acao: { ...base, tipo: "local", para: local, de: veiculo.local }
      });
    }

    case "chave_reserva":
    case "manual": {
      const rotulo = pedido.campo === "manual" ? "Manual" : "Chave reserva";
      const atual = pedido.campo === "manual" ? veiculo.manual : veiculo.chaveReserva;
      if (typeof valor !== "boolean") return mensagem(`${rotulo}: tem ou não tem?`);
      if (atual === valor) return jaEsta(rotulo.toLowerCase());
      return proposta(veiculo, {
        linhas: [{ rotulo, de: simNao(atual), para: simNao(valor) }],
        acao: { ...base, tipo: pedido.campo, para: valor, de: atual }
      });
    }

    case "ipva_pago": {
      const ano = typeof valor === "number" ? valor : ctx.anoAtual;
      if (!Number.isInteger(ano) || ano < 2000 || ano > ctx.anoAtual + 1) return mensagem("Qual o ano do IPVA pago?");
      if (veiculo.anoIpvaPago != null && veiculo.anoIpvaPago >= ano) return mensagem(`Nada a mudar: o IPVA do ${veiculo.placa} já consta pago até ${veiculo.anoIpvaPago}.`);
      return proposta(veiculo, {
        linhas: [{ rotulo: "IPVA pago", de: veiculo.anoIpvaPago == null ? "vazio" : String(veiculo.anoIpvaPago), para: String(ano) }],
        acao: { ...base, tipo: "ipva_pago", para: ano }
      });
    }

    default:
      return mensagem(TEXTO_AJUDA);
  }
}

/** Quem pode propor a alteração: o mesmo cargo que já altera nas telas (IPVA pago: todos). */
export function cargoPermite(pedido: Pick<Pedido, "campo">, role: AppRole): boolean {
  return pedido.campo === "ipva_pago" || hasRequiredRole(role, CARGO_ALTERA_VEICULO);
}

export function proporPendenciaPreco(veiculo: VeiculoAssistente, motivo: string, contextos: ContextoPreco[] = []): RespostaAssistente {
  if (!veiculo.anuncio) return mensagem(`O veículo ${veiculo.placa} não tem anúncio cadastrado.`);
  return proposta(veiculo, {
    texto: "Você vai confirmar uma PENDÊNCIA: o preço já foi trocado no anúncio de verdade. O valor do anúncio aqui passa a ser o de tabela:",
    contextos,
    linhas: [{ rotulo: "Preço do anúncio", de: reais(veiculo.anuncio.valor), para: reais(veiculo.preco) }],
    confirmar: "Confirmar pendência",
    acao: { tipo: "pendencia_preco", carroId: veiculo.id, motivo, anuncioId: veiculo.anuncio.id, para: veiculo.preco }
  });
}

export function proporPendenciaFotos(veiculo: VeiculoAssistente, motivo: string): RespostaAssistente {
  return proposta(veiculo, {
    texto: "Foto não se confirma à mão: vou conferir a pasta. A pendência só sai quando houver foto nela:",
    linhas: [{ rotulo: "Fotos", de: "sem fotos", para: "conferir a pasta" }],
    confirmar: "Conferir fotos",
    acao: { tipo: "pendencia_fotos", carroId: veiculo.id, motivo }
  });
}

type ItemEnvelope = PendenciasAssistente["envelopes"][number];

export function proporGuardarEnvelope(veiculo: VeiculoAssistente, item: ItemEnvelope, motivo: string): RespostaAssistente {
  return proposta(veiculo, {
    texto: "Você vai confirmar uma PENDÊNCIA: o item já voltou para o lugar.",
    linhas: [{ rotulo: item.itemLabel, de: item.situacao, para: guardadoLabel(item.item) }],
    confirmar: "Confirmar pendência",
    acao: { tipo: "pendencia_envelope", carroId: veiculo.id, motivo, item: item.item }
  });
}

export function proporRegistroEnvelope(pedido: Pedido, veiculo: VeiculoAssistente, situacaoAtual: string): RespostaAssistente {
  if (!pedido.itemEnvelope) return mensagem("O que saiu: o envelope, a chave reserva ou a procuração?");
  if (!pedido.observacao) return mensagem("Onde está? Ex.: “a chave reserva da toro está com o despachante”.");
  return proposta(veiculo, {
    linhas: [{ rotulo: ENVELOPE_ITEM_LABEL[pedido.itemEnvelope], de: situacaoAtual, para: pedido.observacao }],
    confirmar: "Registrar",
    acao: { tipo: "registro_envelope", carroId: veiculo.id, motivo: pedido.texto, item: pedido.itemEnvelope, observacao: pedido.observacao }
  });
}

const contar = (quantidade: number, um: string, varios: string) => (quantidade === 1 ? `1 ${um}` : `${quantidade} ${varios}`);

/** O lembrete: uma frase com o que está pendente. */
export function textoPendencias(pendencias: PendenciasAssistente): string {
  const partes = [
    pendencias.precos.length > 0 ? contar(pendencias.precos.length, "anúncio com preço para atualizar", "anúncios com preço para atualizar") : null,
    pendencias.fotos.length > 0 ? contar(pendencias.fotos.length, "veículo sem fotos", "veículos sem fotos") : null,
    pendencias.envelopes.length > 0 ? contar(pendencias.envelopes.length, "item fora do envelope", "itens fora do envelope") : null
  ].filter(Boolean);
  return partes.length > 0 ? `Pendente: ${partes.join(", ")}.` : "Nenhuma pendência.";
}
