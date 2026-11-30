import { describe, expect, it } from "vitest";
import { buildPlaygroundFeedDataTargets, getPlaygroundFeedCellAt, resolveFeedColumnValue } from "@/components/playground/domain/feed-data";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";
import { upsertFeedDefinitionInPage } from "@/components/playground/grid-utils";
import type { PlaygroundFeed } from "@/components/playground/types";

const TITULARES = { responsavel_virado_id: { "t-1": "ROBERTOAUTO" } };
const FALLBACKS = { responsavel_virado_id: "estado_transferencia" };

describe("Se vazio, mostrar (coluna reserva)", () => {
  it("valor presente: mostra o da coluna (com a FK expandida)", () => {
    const row = { responsavel_virado_id: "t-1", estado_transferencia: "VIRADO" };
    expect(resolveFeedColumnValue(row, "responsavel_virado_id", TITULARES, FALLBACKS)).toBe("ROBERTOAUTO");
  });

  it("valor vazio: mostra o da coluna reserva", () => {
    expect(resolveFeedColumnValue({ responsavel_virado_id: null, estado_transferencia: "PROCURACAO" }, "responsavel_virado_id", TITULARES, FALLBACKS)).toBe("PROCURACAO");
    expect(resolveFeedColumnValue({ responsavel_virado_id: "  ", estado_transferencia: "BRANCO" }, "responsavel_virado_id", TITULARES, FALLBACKS)).toBe("BRANCO");
  });

  it("sem reserva configurada: continua vazio", () => {
    expect(resolveFeedColumnValue({ responsavel_virado_id: null, estado_transferencia: "BRANCO" }, "responsavel_virado_id", TITULARES, {})).toBeNull();
  });

  it("vale na célula do alimentador e no fragmento (herda do pai)", () => {
    const feed = {
      id: "f1",
      table: "documentos",
      columns: ["carro_id", "responsavel_virado_id"],
      columnLabels: { carro_id: "Placa", responsavel_virado_id: "Responsável" },
      query: { page: 1, pageSize: 10, query: "", matchMode: "contains", filters: {}, sort: [], relationFilters: [] },
      displayColumnOverrides: {},
      fragments: [
        {
          id: "fr1",
          parentFeedId: "f1",
          sourceColumn: "carro_id",
          valueLiteral: "x",
          valueLabel: "x",
          position: { row: 0, col: 5 },
          query: { page: 1, pageSize: 10, query: "", matchMode: "contains", filters: {}, sort: [], relationFilters: [] },
          columns: ["responsavel_virado_id"],
          columnLabels: {},
          displayColumnOverrides: {},
          renderedAt: "2026-11-30T00:00:00.000Z"
        }
      ],
      anchorFilterColumns: [],
      prochColumns: [],
      columnFallbacks: FALLBACKS,
      position: { row: 0, col: 0 },
      targetRow: 0,
      targetCol: 0,
      renderedAt: "2026-11-30T00:00:00.000Z"
    } as unknown as PlaygroundFeed;
    const [pai, fragmento] = buildPlaygroundFeedDataTargets([feed]);
    const rows = [{ carro_id: "c1", responsavel_virado_id: null, estado_transferencia: "PROCURACAO" }];
    expect(getPlaygroundFeedCellAt(pai, rows, 1, 1)?.value).toBe("PROCURACAO");
    expect(fragmento.columnFallbacks).toEqual(FALLBACKS);
  });

  it("sobrevive à migração da pasta e ao salvar; reserva inválida é descartada", () => {
    const pasta = migratePlaygroundWorkbook({
      pages: [
        {
          id: "p1",
          name: "DOCUMENTOS",
          feeds: [
            {
              id: "f1",
              table: "documentos",
              columns: ["carro_id", "responsavel_virado_id"],
              query: {},
              position: { row: 0, col: 0 },
              columnFallbacks: { responsavel_virado_id: "estado_transferencia", carro_id: "carro_id", fora: "x" }
            }
          ]
        }
      ]
    });
    const feed = pasta.pages[0].feeds[0];
    expect(feed.columnFallbacks).toEqual({ responsavel_virado_id: "estado_transferencia" });

    const salvo = upsertFeedDefinitionInPage({
      page: pasta.pages[0],
      feed: { ...feed, targetRow: 0, targetCol: 0, columnFallbacks: feed.columnFallbacks }
    });
    expect(salvo.feed.columnFallbacks).toEqual({ responsavel_virado_id: "estado_transferencia" });
  });
});
