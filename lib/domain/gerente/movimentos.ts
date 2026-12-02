/**
 * Movimentações da aba Gerente — puro. Traduz uma linha da auditoria do banco
 * (já montada por `listAuditoria`) numa frase de negócio: "Preço baixou",
 * "Venda concluída", "CRLV: BRANCO → VIRADO"…
 */
import { formatAuditValue } from "@/lib/domain/auditoria/changes";
import type { Movimento, TipoMovimento, TomMovimento } from "@/lib/domain/gerente/types";

/** O que a tradução precisa de uma entrada da auditoria (`AuditEntry`). */
export type EntradaAuditoria = {
  id: string;
  at: string;
  action: string;
  table: string;
  tableLabel: string;
  placa: string | null;
  carroId: string | null;
  author: { name: string; system: boolean };
  details: string | null;
  changes: Array<{ field: string; before: unknown; after: unknown; label: string; beforeText?: string; afterText?: string }>;
};

/** Tabelas de cada filtro (allow-list: o cliente escolhe o tipo, nunca a tabela). */
export const TABELAS_DO_TIPO: Record<TipoMovimento, string[]> = {
  todos: ["carros", "vendas", "venda_entradas", "documentos", "notas_fiscais", "pericias", "venda_documentos", "anuncios", "observacoes", "revisoes", "finalizados"],
  carros: ["carros", "finalizados"],
  precos: ["carros"],
  vendas: ["vendas", "venda_entradas"],
  documentos: ["documentos", "notas_fiscais", "pericias", "venda_documentos"],
  anuncios: ["anuncios"]
};

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const ESTADO_VENDA_LABEL: Record<string, string> = {
  aberta: "reserva",
  concluida: "concluída",
  cancelada: "cancelada",
  obsoleta: "obsoleta"
};

function dinheiro(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? BRL.format(value) : "—";
}

type Change = EntradaAuditoria["changes"][number];

function valor(change: Change, lado: "before" | "after"): string {
  const texto = lado === "before" ? change.beforeText : change.afterText;
  return texto ?? formatAuditValue(change[lado], change.field);
}

function de(change: Change): string {
  return `${valor(change, "before")} → ${valor(change, "after")}`;
}

/** O resto que mudou: até 2 campos com o valor ("Envelope: ABERTO → FECHANDO"); mais que isso, só os nomes. */
function outros(changes: Change[], usados: string[]): string | null {
  const resto = changes.filter((change) => !usados.includes(change.field));
  if (resto.length === 0) return null;
  if (resto.length <= 2) return resto.map((change) => `${change.label}: ${de(change)}`).join(" · ");
  const nomes = resto.map((change) => change.label);
  return nomes.length > 4 ? `${nomes.slice(0, 4).join(", ")} e mais ${nomes.length - 4}` : nomes.join(", ");
}

function juntar(...partes: Array<string | null | undefined>): string | null {
  const texto = partes.filter((parte): parte is string => Boolean(parte)).join(" · ");
  return texto || null;
}

type Frase = { titulo: string; detalhe: string | null; tom: TomMovimento };

function fraseCarro(entry: EntradaAuditoria, campo: (field: string) => Change | undefined): Frase {
  if (entry.action === "INSERT") {
    const preco = campo("preco_original");
    return { titulo: "Entrou no estoque", detalhe: preco ? `Preço ${dinheiro(preco.after)}` : null, tom: "entrada" };
  }
  if (entry.action === "DELETE") return { titulo: "Removido do cadastro", detalhe: null, tom: "alerta" };

  const preco = campo("preco_original");
  if (preco) {
    const antes = typeof preco.before === "number" ? preco.before : null;
    const depois = typeof preco.after === "number" ? preco.after : null;
    const titulo = antes != null && depois != null ? (depois < antes ? "Preço baixou" : "Preço subiu") : "Preço alterado";
    return { titulo, detalhe: juntar(`${dinheiro(preco.before)} → ${dinheiro(preco.after)}`, outros(entry.changes, ["preco_original"])), tom: "preco" };
  }
  const estado = campo("estado_venda");
  if (estado) {
    const vendido = String(estado.after ?? "").toUpperCase() === "VENDIDO";
    return { titulo: vendido ? "Marcado como vendido" : "Situação de venda alterada", detalhe: juntar(de(estado), outros(entry.changes, ["estado_venda"])), tom: vendido ? "venda" : "neutro" };
  }
  const estoque = campo("em_estoque");
  if (estoque) {
    return { titulo: estoque.after === true ? "Voltou ao estoque" : "Saiu do estoque", detalhe: outros(entry.changes, ["em_estoque"]), tom: estoque.after === true ? "entrada" : "neutro" };
  }
  return { titulo: "Cadastro atualizado", detalhe: outros(entry.changes, []), tom: "neutro" };
}

function fraseVenda(entry: EntradaAuditoria, campo: (field: string) => Change | undefined): Frase {
  const comprador = campo("comprador_nome");
  const total = campo("valor_total");
  if (entry.action === "INSERT") {
    const estado = campo("estado_venda");
    const reserva = estado?.after === "aberta";
    return {
      titulo: reserva ? "Reserva aberta" : "Venda registrada",
      detalhe: juntar(comprador ? valor(comprador, "after") : null, total ? dinheiro(total.after) : null),
      tom: "venda"
    };
  }
  if (entry.action === "DELETE") return { titulo: "Venda apagada", detalhe: null, tom: "alerta" };

  const estado = campo("estado_venda");
  if (estado?.after === "concluida") return { titulo: "Venda concluída", detalhe: outros(entry.changes, ["estado_venda", "estagio"]), tom: "venda" };
  if (estado?.after === "cancelada") return { titulo: "Venda cancelada", detalhe: outros(entry.changes, ["estado_venda"]), tom: "alerta" };
  if (estado) {
    const antes = ESTADO_VENDA_LABEL[String(estado.before)] ?? String(estado.before ?? "—");
    const depois = ESTADO_VENDA_LABEL[String(estado.after)] ?? String(estado.after ?? "—");
    return { titulo: "Situação da venda alterada", detalhe: `${antes} → ${depois}`, tom: "neutro" };
  }
  const estagio = campo("estagio");
  if (estagio?.after === "fechado") return { titulo: "Veículo entregue", detalhe: outros(entry.changes, ["estagio", "data_entrega"]), tom: "venda" };
  if (estagio?.after === "finalizado") return { titulo: "Venda finalizada", detalhe: null, tom: "neutro" };
  if (estagio?.after === "aberto") return { titulo: "Entrega desfeita", detalhe: outros(entry.changes, ["estagio", "data_entrega"]), tom: "alerta" };
  return { titulo: "Venda atualizada", detalhe: outros(entry.changes, []), tom: "neutro" };
}

const ACAO_VERBO: Record<string, string> = { INSERT: "criado", UPDATE: "alterado", DELETE: "removido" };

export function fraseDoMovimento(entry: EntradaAuditoria): Frase {
  const campo = (field: string) => entry.changes.find((change) => change.field === field);

  switch (entry.table) {
    case "carros":
      return fraseCarro(entry, campo);
    case "vendas":
      return fraseVenda(entry, campo);
    case "venda_entradas": {
      const valorEntrada = campo("valor");
      const titulo = entry.action === "INSERT" ? "Entrada da venda lançada" : entry.action === "DELETE" ? "Entrada da venda removida" : "Entrada da venda alterada";
      return { titulo, detalhe: valorEntrada ? dinheiro(valorEntrada.after ?? valorEntrada.before) : null, tom: "neutro" };
    }
    case "documentos": {
      const crlv = campo("estado_transferencia");
      if (crlv && entry.action === "UPDATE") return { titulo: "Situação do CRLV alterada", detalhe: juntar(de(crlv), outros(entry.changes, ["estado_transferencia"])), tom: "neutro" };
      if (entry.action === "INSERT") return { titulo: "Documentação aberta", detalhe: null, tom: "neutro" };
      return { titulo: "Documentação atualizada", detalhe: outros(entry.changes, []), tom: "neutro" };
    }
    case "anuncios": {
      const estado = campo("estado_anuncio");
      const valorAnuncio = campo("valor_anuncio");
      if (entry.action === "INSERT") return { titulo: "Anúncio criado", detalhe: valorAnuncio ? dinheiro(valorAnuncio.after) : null, tom: "entrada" };
      if (estado) return { titulo: "Anúncio mudou de estado", detalhe: juntar(de(estado), outros(entry.changes, ["estado_anuncio"])), tom: "neutro" };
      if (valorAnuncio) return { titulo: "Valor do anúncio alterado", detalhe: `${dinheiro(valorAnuncio.before)} → ${dinheiro(valorAnuncio.after)}`, tom: "preco" };
      return { titulo: entry.action === "DELETE" ? "Anúncio removido" : "Anúncio atualizado", detalhe: outros(entry.changes, []), tom: "neutro" };
    }
    case "finalizados":
      return { titulo: entry.action === "INSERT" ? "Veículo finalizado (arquivado)" : `Finalizado ${ACAO_VERBO[entry.action] ?? "alterado"}`, detalhe: null, tom: "neutro" };
    case "venda_documentos":
      return { titulo: entry.action === "INSERT" ? "Documento Word criado" : entry.action === "DELETE" ? "Documento Word apagado" : "Documento Word editado", detalhe: null, tom: "neutro" };
    default:
      return {
        titulo: `${entry.tableLabel}: registro ${ACAO_VERBO[entry.action] ?? "alterado"}`,
        detalhe: entry.action === "UPDATE" ? outros(entry.changes, []) : null,
        tom: entry.action === "DELETE" ? "alerta" : "neutro"
      };
  }
}

export function paraMovimento(entry: EntradaAuditoria): Movimento {
  const frase = fraseDoMovimento(entry);
  return {
    id: entry.id,
    at: entry.at,
    tabela: entry.table,
    titulo: frase.titulo,
    detalhe: frase.detalhe,
    tom: frase.tom,
    placa: entry.placa,
    carroId: entry.carroId,
    autor: entry.author.name,
    sistema: entry.author.system,
    motivo: entry.details
  };
}
