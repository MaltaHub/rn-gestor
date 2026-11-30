import { describe, expect, it } from "vitest";
import {
  buildPlaygroundFeedCellIndex,
  buildPlaygroundFeedDataTargets,
  getAnchoredTitleCell,
  type PlaygroundFeedDataRecord
} from "@/components/playground/domain/feed-data";
import { DEFAULT_PLAYGROUND_FEED_QUERY } from "@/components/playground/domain/feed-query";
import { detectPlaygroundProblems } from "@/components/playground/domain/grid-problems";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";
import type { PlaygroundFeed, PlaygroundFeedFragment } from "@/components/playground/types";

function fragment(partial: Partial<PlaygroundFeedFragment> & { id: string; row: number; col: number }): PlaygroundFeedFragment {
  return {
    parentFeedId: "f1",
    sourceColumn: "local",
    valueLiteral: "LOJA",
    valueLabel: "Loja",
    query: DEFAULT_PLAYGROUND_FEED_QUERY,
    displayColumnOverrides: {},
    ...partial,
    position: { row: partial.row, col: partial.col }
  };
}

function feed(fragments: PlaygroundFeedFragment[]): PlaygroundFeed {
  return {
    id: "f1",
    table: "carros",
    position: { row: 0, col: 10 },
    columns: ["placa"],
    columnLabels: { placa: "Placa" },
    query: DEFAULT_PLAYGROUND_FEED_QUERY,
    displayColumnOverrides: {},
    showPaginationInHeader: false,
    hideColumnHeader: false,
    hidden: true,
    fragments,
    prochColumns: [],
    anchorFilterColumns: [],
    targetRow: 0,
    targetCol: 10,
    renderedAt: "2026-11-30T00:00:00.000Z"
  };
}

function record(targetId: string, rows: number): PlaygroundFeedDataRecord {
  return {
    targetId,
    requestKey: targetId,
    rows: Array.from({ length: rows }, (_value, index) => ({ placa: `AAA${index}` })),
    totalRows: rows,
    status: "ready",
    loadedAt: "2026-11-30T00:00:00.000Z"
  };
}

describe("titulo ancorado do fragmento", () => {
  it("aparece na celula de cima do canto, com o nome do fragmento", () => {
    const targets = buildPlaygroundFeedDataTargets([feed([fragment({ id: "fr", row: 3, col: 2, titleAnchor: true })])]);
    expect(targets[0].anchoredTitle).toBe("Loja");
    const cells = buildPlaygroundFeedCellIndex(targets, { fr: record("fr", 1).rows });
    expect(cells["2:2"]).toMatchObject({ value: "Loja", feedId: "fr", style: { bold: true } });
    expect(cells["3:2"].value).toBe("Placa");
  });

  it("sem a opcao (ou na primeira linha) nao ha titulo", () => {
    const off = buildPlaygroundFeedDataTargets([feed([fragment({ id: "fr", row: 3, col: 2 })])]);
    expect(off[0].anchoredTitle).toBeUndefined();
    const top = buildPlaygroundFeedDataTargets([feed([fragment({ id: "fr", row: 0, col: 2, titleAnchor: true })])]);
    expect(getAnchoredTitleCell(top[0])).toBeNull();
  });

  it("nao pisa na area de cima e acusa a sobreposicao", () => {
    // "cima" ocupa linhas 0..2 (cabecalho + 2 linhas); "baixo" comeca na linha 3 com titulo na 2.
    const targets = buildPlaygroundFeedDataTargets([
      feed([
        fragment({ id: "cima", row: 0, col: 2, valueLabel: "Cima" }),
        fragment({ id: "baixo", row: 3, col: 2, valueLabel: "Baixo", titleAnchor: true })
      ])
    ]);
    const rows = { cima: record("cima", 2).rows, baixo: record("baixo", 1).rows };
    const cells = buildPlaygroundFeedCellIndex(targets, rows);
    expect(cells["2:2"]).toMatchObject({ value: "AAA1", feedId: "cima" });

    const problems = detectPlaygroundProblems({
      targets,
      recordsByTargetId: { cima: record("cima", 2), baixo: record("baixo", 1) },
      feedDisplayCells: cells,
      manualCells: {}
    });
    expect(problems.some((problem) => problem.id === "title-overlap:baixo:cima")).toBe(true);
  });

  it("a opcao sobrevive a migracao do workbook", () => {
    const workbook = migratePlaygroundWorkbook({
      version: 99,
      activePageId: "p1",
      pages: [
        {
          id: "p1",
          name: "Página 1",
          rowCount: 20,
          colCount: 20,
          cells: {},
          feeds: [feed([fragment({ id: "fr", row: 3, col: 2, titleAnchor: true })])]
        }
      ]
    });
    expect(workbook.pages[0].feeds[0].fragments[0].titleAnchor).toBe(true);
  });
});
