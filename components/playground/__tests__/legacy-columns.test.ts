import { describe, expect, it } from "vitest";
import { traduzirFiltroResponsavelVirado } from "@/components/playground/domain/legacy-columns";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";

describe("traduzirFiltroResponsavelVirado", () => {
  it.each([
    ["=NÃO CHEGOU", "=AGUARDANDO"],
    ["AZ SEGUROS|BRANCO|IRACEMA|PROCURAÇÃO|ROBERTO FILHO|ROBERTOAUTO|NICOLAS", "BRANCO|PROCURACAO|VIRADO"],
    ["ROBERTOAUTO", "VIRADO"],
    ["=BRANCO", "=BRANCO"],
    ["", ""]
  ])("%s -> %s", (entrada, saida) => {
    expect(traduzirFiltroResponsavelVirado(entrada)).toBe(saida);
  });
});

describe("alimentador antigo de DOCUMENTOS (responsavel_virado removido)", () => {
  const pasta = {
    pages: [
      {
        id: "p1",
        name: "DOCUMENTOS",
        feeds: [
          {
            id: "f1",
            table: "documentos",
            title: "Veículos 1",
            columns: ["carro_id", "responsavel_virado"],
            columnLabels: { carro_id: "Placa", responsavel_virado: "Responsável" },
            anchorFilterColumns: ["envelope", "responsavel_virado"],
            displayColumnOverrides: { carro_id: "placa" },
            query: {
              page: 1,
              pageSize: 35,
              sort: [{ dir: "asc", column: "responsavel_virado" }],
              filters: { envelope: "ABERTO|AUSENTE|PRONTO", responsavel_virado: "AZ SEGUROS|BRANCO|PROCURAÇÃO" }
            },
            position: { col: 0, row: 1 }
          },
          {
            id: "f2",
            table: "carros",
            columns: ["placa", "responsavel_virado"],
            query: { filters: { responsavel_virado: "x" } },
            position: { col: 5, row: 1 }
          }
        ]
      }
    ]
  };

  it("troca filtro, ordem, âncora e coluna pelos campos novos", () => {
    const feed = migratePlaygroundWorkbook(pasta).pages[0].feeds.find((item) => item.id === "f1")!;
    expect(feed.columns).toEqual(["carro_id", "responsavel_virado_id"]);
    expect(feed.columnLabels.responsavel_virado_id).toBe("Responsável");
    expect(feed.query.filters).toEqual({ envelope: "ABERTO|AUSENTE|PRONTO", estado_transferencia: "BRANCO|PROCURACAO|VIRADO" });
    expect(feed.query.sort).toEqual([{ dir: "asc", column: "estado_transferencia" }]);
    expect(feed.anchorFilterColumns).toEqual(expect.arrayContaining(["envelope", "estado_transferencia"]));
    expect(JSON.stringify(feed)).not.toContain('"responsavel_virado"');
  });

  it("só mexe em DOCUMENTOS", () => {
    const feed = migratePlaygroundWorkbook(pasta).pages[0].feeds.find((item) => item.id === "f2")!;
    expect(feed.columns).toEqual(["placa", "responsavel_virado"]);
  });
});
