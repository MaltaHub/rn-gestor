import { describe, expect, it } from "vitest";
import { situacaoRevisao } from "@/lib/domain/revisoes/situacao";

const base = { garantiaSituacao: "ATIVA", proximaEm: "2027-04-22", proximaKm: 20_000, hodometro: 10_000, hoje: "2026-12-02" };

describe("situacaoRevisao", () => {
  it("em dia até a data e o km previstos", () => {
    expect(situacaoRevisao(base)).toBe("EM DIA");
    expect(situacaoRevisao({ ...base, proximaEm: "2026-12-02" })).toBe("EM DIA");
  });

  it("atrasada quando a data passou OU o hodômetro chegou no km", () => {
    expect(situacaoRevisao({ ...base, proximaEm: "2026-12-01" })).toBe("ATRASADA");
    expect(situacaoRevisao({ ...base, hodometro: 20_000 })).toBe("ATRASADA");
    expect(situacaoRevisao({ ...base, proximaEm: null, hodometro: 20_001 })).toBe("ATRASADA");
  });

  it("garantia não ativa ou sem informação: fazer ativação", () => {
    expect(situacaoRevisao({ ...base, garantiaSituacao: "NAO_ATIVA" })).toBe("FAZER ATIVAÇÃO");
    expect(situacaoRevisao({ ...base, garantiaSituacao: "SEM_INFORMACAO" })).toBe("FAZER ATIVAÇÃO");
  });

  it("sem data e sem km não há previsão", () => {
    expect(situacaoRevisao({ ...base, proximaEm: null, proximaKm: null })).toBe("SEM PREVISÃO");
  });
});
