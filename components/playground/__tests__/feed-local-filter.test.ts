import { describe, expect, it } from "vitest";
import { buildPlaygroundFeedRequestParams, type PlaygroundFeedDataTarget } from "@/components/playground/domain/feed-data";
import { filterFeedBlockRows, matchesFeedFilter } from "@/components/playground/domain/feed-local-filter";
import { buildParentFeedQueryExcludingFragments, withFeedFilter } from "@/components/playground/domain/feed-query";
import type { PlaygroundFeedQuery } from "@/components/playground/types";

const query: PlaygroundFeedQuery = {
  page: 2,
  pageSize: 35,
  query: "",
  matchMode: "contains",
  filters: { envelope: "AUSENTE|ABERTO", estado_transferencia: "=VIRADO" },
  sort: [],
  relationFilters: []
};
const alvo = (pageIndexed: boolean) =>
  ({ table: "documentos", query, pageIndexed, lockedFilterColumns: ["envelope"] }) as unknown as PlaygroundFeedDataTarget;

describe("filtros do bloco paginado", () => {
  it("a âncora define as páginas; o resto filtra só as linhas da página", () => {
    expect(buildPlaygroundFeedRequestParams(alvo(true))).toMatchObject({ page: 2, filters: { envelope: "AUSENTE|ABERTO" } });
    const rows = [
      { id: 1, estado_transferencia: "VIRADO" },
      { id: 2, estado_transferencia: "BRANCO" }
    ];
    expect(filterFeedBlockRows(rows, alvo(true)).map((row) => row.id)).toEqual([1]);
  });

  it("bloco sem paginação filtra tudo no servidor", () => {
    expect(buildPlaygroundFeedRequestParams(alvo(false)).filters).toEqual(query.filters);
    const rows = [{ id: 2, estado_transferencia: "BRANCO" }];
    expect(filterFeedBlockRows(rows, alvo(false))).toBe(rows);
  });

  it("filtrar (ou ter fragmentos) não volta para a página 1", () => {
    expect(withFeedFilter(query, "placa", "=A").page).toBe(2);
    expect(buildParentFeedQueryExcludingFragments({ parentQuery: query, sourceColumn: "envelope", valueLiterals: ["ABERTO"] }).page).toBe(2);
  });

  it("mesma linguagem de filtro do servidor", () => {
    const casos: Array<[unknown, string, boolean]> = [
      ["VIRADO", "=VIRADO", true],
      ["BRANCO", "VIRADO|BRANCO", true],
      ["BRANCO", "EXCETO VIRADO|BRANCO", false],
      [null, "VAZIO", true],
      ["x", "!VAZIO", true],
      [null, "EXCETO VAZIO", false],
      [2020, ">=2020", true],
      [2019, ">2019", false],
      [null, ">1", false],
      ["2026-12-02", "<2026-12-03", true],
      ["ROBERTOAUTO", "berto", true],
      [5, "!=5", false],
      [true, "=true", true]
    ];
    for (const [valor, expressao, esperado] of casos) expect(matchesFeedFilter(valor, expressao), expressao).toBe(esperado);
  });
});
