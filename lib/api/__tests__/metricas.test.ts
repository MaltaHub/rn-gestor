import { describe, expect, it } from "vitest";
import { rotaDaMetrica } from "@/lib/api/metricas";

describe("rota da métrica", () => {
  it("troca id, placa e chave por :id e mantém o nome da rota", () => {
    expect(rotaDaMetrica("/api/v1/vendedor/veiculos/11111111-1111-4111-8111-111111111111")).toBe("/api/v1/vendedor/veiculos/:id");
    expect(rotaDaMetrica("/api/v1/grid/carros")).toBe("/api/v1/grid/carros");
    expect(rotaDaMetrica("/api/v1/consulta/ABC1D23")).toBe("/api/v1/consulta/:id");
    expect(rotaDaMetrica(`/api/v1/${"a".repeat(31)}`)).toBe("/api/v1/:id");
    expect(rotaDaMetrica(`/api/${"rota/".repeat(60)}`).length).toBeLessThanOrEqual(120);
  });
});
