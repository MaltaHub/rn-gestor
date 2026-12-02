import { describe, expect, it } from "vitest";
import { buildCompactPrintHtml, dividirBlocos, paginar, type BlocoCompacto } from "@/lib/domain/relatorios/compacto";
import { relatorioDocumentos, responsavelOuSituacao, type DocumentoRelatorio } from "@/lib/domain/relatorios/documentos";
import { agruparRepetidos, familiaDoModelo, relatorioRepetidos, rotuloDaFamilia, type CarroRepetido } from "@/lib/domain/relatorios/repetidos";

function carro(placa: string, modelo: string | null, extra: Partial<CarroRepetido> = {}): CarroRepetido {
  return { id: placa, placa, modelo, cor: "BRANCO", anoFab: 2020, anoMod: 2021, hodometro: 50_000, preco: 60_000, local: "Loja 1", ...extra };
}

describe("familiaDoModelo", () => {
  it("é a primeira palavra do modelo, em caixa alta e sem acento", () => {
    expect(familiaDoModelo("ONIX 1.0 LT TURBO")).toBe("ONIX");
    expect(familiaDoModelo("  kwid zen 2 1.0")).toBe("KWID");
    expect(familiaDoModelo("Kardian 1.0")).toBe("KARDIAN");
    expect(familiaDoModelo("KA SE 1.0")).toBe("KA");
    expect(familiaDoModelo("Fiat Uno")).toBe("FIAT");
    expect(familiaDoModelo(null)).toBeNull();
  });

  it("rótulo legível: Onix, Ka; sigla curta fica em caixa alta", () => {
    expect(rotuloDaFamilia("ONIX")).toBe("Onix");
    expect(rotuloDaFamilia("KA")).toBe("Ka");
    expect(rotuloDaFamilia("GOL")).toBe("Gol");
    expect(rotuloDaFamilia("BYD")).toBe("BYD");
    expect(rotuloDaFamilia("HB20")).toBe("HB20");
    expect(rotuloDaFamilia("208")).toBe("208");
  });
});

describe("agruparRepetidos", () => {
  const carros = [
    carro("ONX3", "ONIX 1.0 LT", { anoMod: 2022 }),
    carro("ONX1", "ONIX 1.0 LT", { anoMod: 2020, hodometro: 80_000 }),
    carro("ONX2", "ONIX 1.0 LT", { anoMod: 2020, hodometro: 30_000 }),
    carro("ONXP", "ONIX PLUS 1.0", { anoMod: 2019 }),
    carro("KA1", "KA SE 1.0"),
    carro("KA2", "KA SEL 1.5"),
    carro("KRD", "KARDIAN 1.0"),
    carro("SEM", null)
  ];

  it("não deixa faltar grupo com 2+ carros e tira os únicos", () => {
    expect(agruparRepetidos(carros).map((grupo) => [grupo.familia, grupo.carros.length])).toEqual([
      ["KA", 2],
      ["ONIX", 4]
    ]);
  });

  it("ordena por modelo, depois ano, depois km, depois preço", () => {
    const onix = agruparRepetidos(carros).find((grupo) => grupo.familia === "ONIX")!;
    expect(onix.carros.map((item) => item.placa)).toEqual(["ONX2", "ONX1", "ONX3", "ONXP"]);
  });

  it("relatório: título com a contagem e o resumo dos grupos", () => {
    const relatorio = relatorioRepetidos(carros);
    expect(relatorio.blocos.map((bloco) => bloco.titulo)).toEqual(["2 Ka", "4 Onix"]);
    expect(relatorio.resumo[0]).toBe("6 repetidos em 2 grupos");
    expect(relatorio.blocos[1].linhas[0].celulas.slice(0, 2)).toEqual(["ONIX 1.0 LT", "ONX2"]);
  });
});

describe("relatorioDocumentos", () => {
  const docs: DocumentoRelatorio[] = [
    { placa: "AAA1", renavam: "1", titular: "ROBERTOAUTO", crlv: "VIRADO", envelope: "ABERTO" },
    { placa: "BBB2", renavam: "2", titular: null, crlv: "AGUARDANDO", envelope: "AUSENTE" },
    { placa: "CCC3", renavam: "3", titular: null, crlv: "PROCURACAO", envelope: "PRONTO" },
    { placa: "DDD4", renavam: "4", titular: "AZ SEGUROS", crlv: "VIRADO", envelope: "FECHADO" }
  ];

  it("só envelopes na loja; titulares primeiro; sem titular mostra o CRLV", () => {
    const relatorio = relatorioDocumentos(docs);
    const veiculos = relatorio.blocos[0];
    expect(veiculos.linhas.map((linha) => linha.celulas)).toEqual([
      ["AAA1", "ROBERTOAUTO", "1"],
      ["BBB2", "AGUARDANDO", "2"],
      ["CCC3", "PROCURAÇÃO", "3"]
    ]);
    expect(veiculos.linhas[1].destaque).toBeTruthy();
    expect(relatorio.blocos[1].titulo).toContain("(1)");
    expect(relatorio.resumo).toEqual(["Total: 3", "Virados: 1", "Aguardando CRLV: 1"]);
  });

  it("responsável vazio cai na situação do CRLV", () => {
    expect(responsavelOuSituacao({ placa: "X", renavam: null, titular: "  ", crlv: "BRANCO", envelope: "ABERTO" })).toBe("BRANCO");
  });
});

describe("layout compacto", () => {
  const bloco: BlocoCompacto = { titulo: "Lista", colunas: [{ label: "Placa" }], linhas: Array.from({ length: 7 }, (_, i) => ({ celulas: [`P${i}`] })) };

  it("corta bloco longo e marca a continuação", () => {
    const partes = dividirBlocos([bloco], 5);
    expect(partes.map((parte) => [parte.titulo, parte.linhas.length])).toEqual([
      ["Lista", 5],
      ["Lista (cont.)", 2]
    ]);
  });

  it("HTML escapa o conteúdo e usa a orientação e as colunas pedidas", () => {
    const html = buildCompactPrintHtml(
      { titulo: "<b>x</b>", resumo: [], blocos: [bloco], colunasNaFolha: 3, linhasPorBloco: 40, orientacao: "paisagem" },
      { agora: new Date("2026-12-01T12:00:00Z"), timeZone: "America/Sao_Paulo" }
    );
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("size: A4 landscape");
    expect(html.match(/class="coluna"/g)).toHaveLength(3);
    expect(html).not.toContain("<b>x</b>");
  });

  it("paginar: enche a coluna, passa para a próxima e só então abre outra folha", () => {
    const de = (n: number, titulo: string): BlocoCompacto => ({ titulo, colunas: [{ label: "P" }], linhas: Array.from({ length: n }, () => ({ celulas: ["x"] })) });
    // Retrato: cabem 50 linhas por coluna.
    const folhas = paginar({ titulo: "t", resumo: [], blocos: [de(30, "A"), de(30, "B"), de(30, "C"), de(5, "D")], colunasNaFolha: 2, linhasPorBloco: 40, orientacao: "retrato" });
    expect(folhas.map((folha) => folha.map((coluna) => coluna.map((bloco) => bloco.titulo)))).toEqual([
      [["A"], ["B"]],
      [["C", "D"], []]
    ]);
  });

  it("paginar: bloco maior que a coluna é cortado e continua na coluna seguinte", () => {
    const grande: BlocoCompacto = { titulo: "G", colunas: [{ label: "P" }], linhas: Array.from({ length: 90 }, () => ({ celulas: ["x"] })) };
    const [folha] = paginar({ titulo: "t", resumo: [], blocos: [grande], colunasNaFolha: 3, linhasPorBloco: 200, orientacao: "retrato" });
    expect(folha.map((coluna) => coluna.map((bloco) => bloco.linhas.length))).toEqual([[50], [40], []]);
  });
});
