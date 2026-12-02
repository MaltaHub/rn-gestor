import { describe, expect, it } from "vitest";
import { calcularResumo, faixaDaIdade, hojeBrasilia, intervalosDoPeriodo, mesesAte, type CarroEstoqueFato, type VendaFato } from "@/lib/domain/gerente/metricas";

function carro(id: string, dataEntrada: string, extra: Partial<CarroEstoqueFato> = {}): CarroEstoqueFato {
  return { id, placa: id.toUpperCase(), modelo: null, preco: 50_000, dataEntrada, coverUrl: null, vitrine: true, repasse: false, fotos: false, ...extra };
}

function venda(data: string, extra: Partial<VendaFato> = {}): VendaFato {
  return { data, valor: 60_000, vendedor: "Ana", forma: "financiamento", dataEntrada: null, ...extra };
}

describe("hojeBrasilia", () => {
  it("usa UTC−3: 01h UTC ainda é o dia anterior", () => {
    expect(hojeBrasilia(new Date("2026-12-01T01:00:00Z"))).toBe("2026-11-30");
    expect(hojeBrasilia(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12-01");
  });
});

describe("intervalosDoPeriodo", () => {
  it("este mês compara com os mesmos dias do mês passado", () => {
    expect(intervalosDoPeriodo("mes", "2026-03-31")).toEqual({
      atual: { de: "2026-03-01", ate: "2026-03-31" },
      anterior: { de: "2026-02-01", ate: "2026-02-28" }
    });
  });

  it("mês passado em janeiro cai em dezembro do ano anterior", () => {
    expect(intervalosDoPeriodo("mes_anterior", "2027-01-10")).toEqual({
      atual: { de: "2026-12-01", ate: "2026-12-31" },
      anterior: { de: "2026-11-01", ate: "2026-11-30" }
    });
  });

  it("90 dias contam o dia de hoje", () => {
    expect(intervalosDoPeriodo("90d", "2026-12-01")).toEqual({
      atual: { de: "2026-09-03", ate: "2026-12-01" },
      anterior: { de: "2026-06-05", ate: "2026-09-02" }
    });
  });
});

describe("mesesAte", () => {
  it("12 meses terminando no mês atual", () => {
    const meses = mesesAte("2026-12-01");
    expect(meses).toHaveLength(12);
    expect(meses[0]).toEqual({ mes: "2026-01", label: "jan/26" });
    expect(meses[11]).toEqual({ mes: "2026-12", label: "dez/26" });
  });
});

describe("faixaDaIdade", () => {
  it("separa nos limites de 30/60/90", () => {
    expect([0, 30, 31, 60, 61, 90, 91].map(faixaDaIdade)).toEqual(["0-30", "0-30", "31-60", "31-60", "61-90", "61-90", "90+"]);
  });
});

describe("calcularResumo", () => {
  const base = {
    hoje: "2026-12-15",
    periodo: "mes" as const,
    reservados: 2,
    aEntregar: 1,
    geradoEm: "2026-12-15T12:00:00Z"
  };

  it("conta vendas, faturamento, ticket e tempo até vender só do período", () => {
    const resumo = calcularResumo({
      ...base,
      vendas: [
        venda("2026-12-02", { valor: 50_000, dataEntrada: "2026-11-22" }),
        venda("2026-12-10", { valor: null, vendedor: null, dataEntrada: "2026-11-30" }),
        venda("2026-11-05", { valor: 40_000 }),
        venda("2026-11-20", { valor: 99_000 })
      ],
      carrosEstoque: [],
      entradas: ["2026-12-01", "2026-12-14", "2026-11-10"]
    });

    expect(resumo.atual).toEqual({ quantidade: 2, faturamento: 50_000, ticketMedio: 50_000, diasAteVender: 10, entradas: 2 });
    // Mês passado só até o dia 15: a venda de 20/11 fica de fora.
    expect(resumo.anterior.quantidade).toBe(1);
    expect(resumo.porVendedor).toEqual([
      { nome: "Ana", quantidade: 1, faturamento: 50_000 },
      { nome: "Sem vendedor", quantidade: 1, faturamento: 0 }
    ]);
    expect(resumo.porForma).toEqual([{ forma: "financiamento", label: "Financiamento", quantidade: 2 }]);
    expect(resumo.meses.at(-1)).toEqual({ mes: "2026-12", label: "dez/26", quantidade: 2, faturamento: 50_000 });
    expect(resumo.meses.at(-2)?.quantidade).toBe(2);
  });

  it("estoque: vitrine, valor, idade e os mais parados primeiro", () => {
    const resumo = calcularResumo({
      ...base,
      vendas: [],
      entradas: [],
      carrosEstoque: [
        carro("a", "2026-12-10", { preco: 30_000, fotos: true }),
        carro("b", "2026-08-01", { preco: null }),
        carro("c", "2026-10-20"),
        carro("r", "2026-01-01", { vitrine: false, repasse: true })
      ]
    });

    expect(resumo.estoque).toEqual({
      vitrine: 3,
      valorVitrine: 80_000,
      semPreco: 1,
      emEstoque: 4,
      repasse: 1,
      reservados: 2,
      aEntregar: 1,
      idadeMedia: 66
    });
    expect(resumo.idade.map((faixa) => faixa.quantidade)).toEqual([1, 1, 0, 1]);
    // Fotos: só a vitrine conta; os sem foto vêm do mais antigo para o mais novo.
    expect(resumo.fotos.comFoto.map((item) => item.carroId)).toEqual(["a"]);
    expect(resumo.fotos.semFoto.map((item) => item.carroId)).toEqual(["b", "c"]);
    expect(resumo.parados.map((item) => [item.carroId, item.dias])).toEqual([
      ["b", 136],
      ["c", 56],
      ["a", 5]
    ]);
  });
});
