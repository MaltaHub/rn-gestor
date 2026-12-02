/**
 * SITUAÇÃO da garantia/revisão (calculada, nunca gravada) — regra do Kaic, 2026-12-02:
 * garantia não ativa ou sem informação na fábrica = FAZER ATIVAÇÃO; revisão ATRASADA
 * quando a data prevista passou OU o hodômetro chegou no km previsto.
 */
export type SituacaoRevisao = "FAZER ATIVAÇÃO" | "ATRASADA" | "EM DIA" | "SEM PREVISÃO";

export type RevisaoInput = {
  garantiaSituacao: string | null;
  proximaEm: string | null;
  proximaKm: number | null;
  hodometro: number | null;
  /** YYYY-MM-DD (Brasília). */
  hoje: string;
};

export function situacaoRevisao(input: RevisaoInput): SituacaoRevisao {
  if (input.garantiaSituacao === "NAO_ATIVA" || input.garantiaSituacao === "SEM_INFORMACAO") return "FAZER ATIVAÇÃO";
  const passouData = input.proximaEm !== null && input.proximaEm.slice(0, 10) < input.hoje;
  const chegouKm = input.proximaKm !== null && input.hodometro !== null && input.hodometro >= input.proximaKm;
  if (passouData || chegouKm) return "ATRASADA";
  return input.proximaEm === null && input.proximaKm === null ? "SEM PREVISÃO" : "EM DIA";
}
