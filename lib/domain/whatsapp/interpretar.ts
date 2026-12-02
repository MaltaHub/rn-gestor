import { isValidPlaca, normalizePlaca } from "@/lib/domain/veiculo/identificacao";

/**
 * Pedido do bot de WhatsApp, interpretado SEM LLM (regras). A LLM (llm.ts) só entra
 * quando isto devolve `null`, e devolve o mesmo formato: quem decide o que entregar
 * e para quem é sempre o código (service.ts).
 */
export const WHATSAPP_ACOES = ["crlv", "nota", "pericia", "fotos", "estoque", "ajuda"] as const;
export type WhatsappAcao = (typeof WHATSAPP_ACOES)[number];

export type PedidoWhatsapp = {
  acao: WhatsappAcao;
  placa: string | null;
  /** Texto livre complementar: nome do template (estoque) ou "saida" (nota de saída). */
  termo: string | null;
};

export const ACOES_COM_PLACA: ReadonlySet<WhatsappAcao> = new Set(["crlv", "nota", "pericia", "fotos"]);

const PALAVRAS: Array<{ acao: WhatsappAcao; padrao: RegExp }> = [
  { acao: "pericia", padrao: /\b(pericias?|laudos?|vistorias?|cautelar)\b/ },
  { acao: "crlv", padrao: /\b(crlv|crv|licenciamento|documento|doc)\b/ },
  { acao: "nota", padrao: /\b(notas?|nfe?|nf-e|fiscal)\b/ },
  { acao: "fotos", padrao: /\b(fotos?|imagens?|fotografias?)\b/ },
  { acao: "estoque", padrao: /\b(estoque|impressao|imprimir|imprime|relacao)\b/ }
];

const SAUDACAO = /^(oi+|ola|ola+|bom dia|boa tarde|boa noite|ajuda|menu|help|inicio|comandos|\?+)[\s!.?]*$/;

/** Minúsculas, sem acento e com espaços simples: base para as palavras-chave. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Placas válidas do texto, sem repetir (aceita "ABC1D23", "abc-1234", "ABC 1D23"). */
export function extrairPlacas(texto: string): string[] {
  const candidatos = texto.toUpperCase().match(/\b[A-Z]{3}[\s-]?[0-9][A-Z0-9][0-9]{2}\b/g) ?? [];
  return Array.from(new Set(candidatos.map((candidato) => normalizePlaca(candidato)).filter(isValidPlaca)));
}

export function extrairPlaca(texto: string): string | null {
  return extrairPlacas(texto)[0] ?? null;
}

function termoDoEstoque(texto: string): string | null {
  const resto = texto.replace(/\b(o|a|do|da|de|me|manda|mande|envia|envie|quero|pdf|por favor|pfv|pf)\b/g, " ");
  const semPalavra = resto.replace(PALAVRAS.find((p) => p.acao === "estoque")!.padrao, " ").replace(/\s+/g, " ").trim();
  return semPalavra || null;
}

/** Regras: uma palavra-chave de UMA ação. Nenhuma ou mais de uma = `null` (vai para a LLM). */
export function interpretarPorRegra(textoBruto: string): PedidoWhatsapp | null {
  const texto = normalizarTexto(textoBruto);
  if (!texto || SAUDACAO.test(texto)) return { acao: "ajuda", placa: null, termo: null };

  const placa = extrairPlaca(textoBruto);
  const achadas = PALAVRAS.filter((palavra) => palavra.padrao.test(texto)).map((palavra) => palavra.acao);
  // "documento da nota" / "laudo do documento": a palavra mais específica vence a genérica.
  const especificas = achadas.length > 1 ? achadas.filter((acao) => acao !== "crlv" || /\b(crlv|crv)\b/.test(texto)) : achadas;
  if (especificas.length !== 1) return null;

  const acao = especificas[0];
  if (acao === "estoque") return { acao, placa: null, termo: termoDoEstoque(texto) };
  if (acao === "nota") return { acao, placa, termo: /\b(saida|venda)\b/.test(texto) ? "saida" : null };
  return { acao, placa, termo: null };
}

export const TEXTO_AJUDA = [
  "Posso enviar, pela placa:",
  "• *CRLV ABC1D23*",
  "• *Nota ABC1D23* (ou *nota de saída ABC1D23*)",
  "• *Perícia ABC1D23*",
  "• *Fotos ABC1D23*",
  "E também *estoque* (PDF da impressão do site; ex.: *estoque vitrine*)."
].join("\n");
