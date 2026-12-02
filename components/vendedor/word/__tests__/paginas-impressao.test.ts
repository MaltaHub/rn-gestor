import { describe, expect, it } from "vitest";
import { distribuirEmPaginas, type BlocoMedido } from "@/components/vendedor/word/paginas-impressao";

const fluxo = (topo: number, base: number): BlocoMedido => ({ tipo: "fluxo", topo, base });

describe("páginas da impressão", () => {
  it("tudo cabe: uma folha só", () => {
    expect(distribuirEmPaginas([fluxo(0, 400), fluxo(410, 990)], 1000, 18)).toEqual([0, 0]);
  });

  it("o bloco que não cabe abre a folha seguinte e a conta recomeça dali", () => {
    expect(distribuirEmPaginas([fluxo(0, 600), fluxo(610, 1200), fluxo(1210, 1600), fluxo(1610, 1700)], 1000, 18)).toEqual([0, 1, 1, 2]);
  });

  it("quebra manual começa outra folha mesmo com espaço sobrando", () => {
    expect(distribuirEmPaginas([fluxo(0, 100), { tipo: "quebra" }, fluxo(110, 200)], 1000, 18)).toEqual([0, 1, 1]);
  });

  it("bloco maior que a folha não deixa folha vazia antes dele", () => {
    expect(distribuirEmPaginas([fluxo(0, 1500), fluxo(1510, 1600)], 1000, 18)).toEqual([0, 1]);
  });

  it("posição livre fica na folha em que foi solta", () => {
    expect(distribuirEmPaginas([{ tipo: "flutuante", topoMm: -38 }, { tipo: "flutuante", topoMm: 300 }], 1000, 18)).toEqual([0, 1]);
  });
});
