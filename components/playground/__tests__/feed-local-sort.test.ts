import { describe, expect, it } from "vitest";
import { feedNeedsLocalSort, sortAndPageFeedRows } from "@/components/playground/domain/feed-local-sort";
import type { PlaygroundFeedQuery } from "@/components/playground/types";

const query = (sort: PlaygroundFeedQuery["sort"], page = 1, pageSize = 2): PlaygroundFeedQuery => ({
  page,
  pageSize,
  query: "",
  matchMode: "contains",
  filters: {},
  sort,
  relationFilters: []
});

describe("ordenação local do alimentador", () => {
  it("só quando o servidor não sabe ordenar", () => {
    const base = { table: "documentos" as const, displayColumnOverrides: {}, columnFallbacks: {} };
    expect(feedNeedsLocalSort({ ...base, query: query([]) })).toBe(false);
    expect(feedNeedsLocalSort({ ...base, query: query([{ column: "estado_transferencia", dir: "asc" }]) })).toBe(false);
    // placa é virtual em documentos (calculada depois da busca).
    expect(feedNeedsLocalSort({ ...base, query: query([{ column: "placa", dir: "asc" }]) })).toBe(true);
    // FK expandida: o banco ordenaria pelo id.
    expect(
      feedNeedsLocalSort({ ...base, displayColumnOverrides: { responsavel_virado_id: "nome" }, query: query([{ column: "responsavel_virado_id", dir: "asc" }]) })
    ).toBe(true);
    expect(
      feedNeedsLocalSort({ ...base, columnFallbacks: { responsavel_virado_id: "estado_transferencia" }, query: query([{ column: "responsavel_virado_id", dir: "asc" }]) })
    ).toBe(true);
  });

  it("ordena pelo valor EXIBIDO (nome do titular, com reserva) e pagina", () => {
    const rows = [
      { id: 1, responsavel_virado_id: "t-z", estado_transferencia: "VIRADO" },
      { id: 2, responsavel_virado_id: null, estado_transferencia: "BRANCO" },
      { id: 3, responsavel_virado_id: "t-a", estado_transferencia: "VIRADO" }
    ];
    const lookup = { responsavel_virado_id: { "t-z": "AZ SEGUROS", "t-a": "ROBERTOAUTO" } };
    const target = { query: query([{ column: "responsavel_virado_id", dir: "asc" }], 1, 3), columnFallbacks: { responsavel_virado_id: "estado_transferencia" } };
    expect(sortAndPageFeedRows(rows, target, lookup).map((row) => row.id)).toEqual([1, 2, 3]); // AZ SEGUROS, BRANCO, ROBERTOAUTO

    const pagina2 = { ...target, query: query([{ column: "responsavel_virado_id", dir: "desc" }], 2, 2) };
    expect(sortAndPageFeedRows(rows, pagina2, lookup).map((row) => row.id)).toEqual([1]);
  });

  it("vazio fica por último também em ordem decrescente", () => {
    const rows = [
      { id: 1, responsavel_virado_id: null },
      { id: 2, responsavel_virado_id: "t-a" },
      { id: 3, responsavel_virado_id: "t-z" }
    ];
    const lookup = { responsavel_virado_id: { "t-z": "AZ SEGUROS", "t-a": "ROBERTOAUTO" } };
    const alvo = (dir: "asc" | "desc") => ({ query: query([{ column: "responsavel_virado_id", dir }], 1, 3), columnFallbacks: {} });
    expect(sortAndPageFeedRows(rows, alvo("desc"), lookup).map((row) => row.id)).toEqual([2, 3, 1]);
    expect(sortAndPageFeedRows(rows, alvo("asc"), lookup).map((row) => row.id)).toEqual([3, 2, 1]);
  });
});
