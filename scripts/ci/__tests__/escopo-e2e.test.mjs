import { describe, expect, it } from "vitest";
import { decidir, soTesteOuDoc } from "../escopo-e2e.mjs";

const falhas = { status: "failed", failedTests: ["abc"] };
const base = { jaPassou: false, sobDemanda: false, falhas, arquivosDesdeBase: ["tests/e2e/ui-grid.spec.ts"] };

describe("escopo do E2E", () => {
  it("o mesmo commit que já passou não roda de novo", () => {
    expect(decidir({ ...base, jaPassou: true })).toEqual({ escopo: "pular", depois: "nada" });
  });

  it("falha corrigida só na spec: roda só o que falhou", () => {
    expect(decidir(base)).toEqual({ escopo: "falhas", depois: "nada" });
  });

  it("correção no app: as falhas primeiro, a suíte inteira depois", () => {
    expect(decidir({ ...base, arquivosDesdeBase: ["components/x.tsx"] })).toEqual({ escopo: "falhas", depois: "tudo" });
  });

  it("sem a lista confiável do que falhou, roda tudo", () => {
    expect(decidir({ ...base, falhas: null }).escopo).toBe("tudo");
    expect(decidir({ ...base, falhas: { status: "interrupted", failedTests: ["abc"] } }).escopo).toBe("tudo");
    expect(decidir({ ...base, falhas: { status: "failed", failedTests: [] } }).escopo).toBe("tudo");
    expect(decidir({ ...base, arquivosDesdeBase: null }).escopo).toBe("tudo");
  });

  it("sob demanda roda sempre tudo", () => {
    expect(decidir({ ...base, sobDemanda: true, jaPassou: true }).escopo).toBe("tudo");
  });

  it("helper compartilhado dos testes não conta como spec", () => {
    expect(soTesteOuDoc(["tests/e2e/a.spec.ts", "docs/x.md", "CLAUDE.md"])).toBe(true);
    expect(soTesteOuDoc(["tests/e2e/helpers/auth.ts"])).toBe(false);
  });
});
