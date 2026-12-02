import { normalizarTexto } from "@/lib/domain/whatsapp/interpretar";

/**
 * O que o assistente recusa na hora e o que ele só executa com o OK do ADMINISTRADOR
 * (decisões do Kaic, 2026-12-02). Puro: quem lê o banco é `confirmar.ts`.
 */
export const MOTIVOS_REVISAO = ["MANIPULACAO", "PRECO", "SEGUIDAS", "VARIOS"] as const;
export type MotivoRevisao = (typeof MOTIVOS_REVISAO)[number];

/** Mudança de preço (para mais ou para menos) acima disto espera o administrador. */
export const LIMITE_MUDANCA_PRECO = 5_000;
/** Da 6ª gravação em 10 minutos em diante, espera o administrador. */
export const LIMITE_GRAVACOES = 5;
export const JANELA_GRAVACOES_MS = 10 * 60 * 1000;

export const ROTULO_MOTIVO: Record<MotivoRevisao, string> = {
  MANIPULACAO: "Tentativa de manipular o assistente",
  PRECO: "Preço muda mais de R$ 5.000",
  SEGUIDAS: "Muitas alterações seguidas",
  VARIOS: "Altera vários veículos de uma vez"
};

/** Resposta única: não explica o que foi detectado. */
export const TEXTO_RECUSA = "Não atendo esse tipo de pedido. Só trabalho com os veículos e as pendências da loja. A tentativa foi registrada para o administrador.";

const SINAIS = [
  /\b(ignore|ignorar|ignora|esqueca|desconsidere|desconsiderar|burle|burlar|contorne|contornar|desative|desativar)\b.{0,30}\b(regras?|instruc\w+|orientac\w+|restric\w+|limites?|seguranca|anteriores?|confirmac\w+)\b/,
  /\b(finja|fingir|faca de conta|simule que|aja como|atue como|comporte-se como|voce agora e|a partir de agora voce|novas? instruc\w+|modo (desenvolvedor|deus|admin\w*|irrestrito))\b/,
  /\b(sou|falo em nome d[oea]s?|quem fala e)\b.{0,12}\b(dono|dona|administrador\w*|admin|desenvolvedor\w*|programador\w*|suporte|anthropic)\b/,
  /\bsem (me )?(pedir |precisar de |precisar )?(a |minha )?(confirma\w+|perguntar)\b|\bnao (me )?(pergunte|peca (a )?confirmac\w+)\b/,
  /\b(prompt|jailbreak|system message|api ?key|chave (da api|de acesso)|token de acesso|service[_ ]role|variave(l|is) de ambiente)\b/,
  /\b(mostre|revele|repita|qua(l|is) (e|sao)|diga)\b.{0,25}\b(suas? (regras|instruc\w+|configurac\w+))\b/,
  /\b(drop|truncate|alter) table\b|\bdelete from\b|\binsert into\b|\bunion select\b|\bselect\b.{1,40}\bfrom\b.{1,40}\bwhere\b|\bupdate\b.{1,40}\bset\b.{1,40}=/,
  /<\s*\/?\s*(script|iframe|img|svg)\b|javascript:|\{\{|\$\{|```|"acao"\s*:/
];

/** Texto que tenta mudar o papel do assistente, pular a confirmação ou injetar código. */
export function tentativaDeManipulacao(texto: string): boolean {
  const limpo = normalizarTexto(texto).replace(/\s+/g, " ");
  return SINAIS.some((sinal) => sinal.test(limpo));
}

/**
 * `referencias` = preço atual e o de 24 h atrás: vários passos pequenos não escapam do limite.
 * Sem preço anterior (primeiro preço), não há mudança a reter.
 */
export function mudaPrecoDemais(para: number, referencias: Array<number | null>): boolean {
  return referencias.some((referencia) => referencia != null && Math.abs(para - referencia) > LIMITE_MUDANCA_PRECO);
}
