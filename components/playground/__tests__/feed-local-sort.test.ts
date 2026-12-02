import { describe, expect, it } from "vitest";
import { buildPlaygroundFeedRequestParams, type PlaygroundFeedDataTarget } from "@/components/playground/domain/feed-data";
import { sortFeedBlockRows } from "@/components/playground/domain/feed-local-sort";
import { toggleFeedSort } from "@/components/playground/domain/feed-query";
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

const alvo = (sort: PlaygroundFeedQuery["sort"], columnFallbacks: Record<string, string> = {}) => ({ query: query(sort), columnFallbacks });
const ids = (rows: Array<Record<string, unknown>>) => rows.map((row) => row.id);

describe("ordenação dentro do bloco", () => {
  it("ordenar não troca a página nem as linhas do bloco", () => {
    const pagina2 = query([], 2);
    const ordenada = toggleFeedSort(pagina2, "placa", false);
    expect(ordenada.page).toBe(2);
    // A busca usa a ordem base: os blocos 1/2 e 2/2 são sempre disjuntos.
    const params = buildPlaygroundFeedRequestParams({ table: "documentos", query: ordenada } as PlaygroundFeedDataTarget);
    expect(params).toMatchObject({ page: 2, sort: [] });
  });

  it("ordena pelo valor EXIBIDO (nome do titular, com reserva)", () => {
    const rows = [
      { id: 1, responsavel_virado_id: "t-z", estado_transferencia: "VIRADO" },
      { id: 2, responsavel_virado_id: null, estado_transferencia: "BRANCO" },
      { id: 3, responsavel_virado_id: "t-a", estado_transferencia: "VIRADO" }
    ];
    const lookup = { responsavel_virado_id: { "t-z": "AZ SEGUROS", "t-a": "ROBERTOAUTO" } };
    const reserva = { responsavel_virado_id: "estado_transferencia" };
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "responsavel_virado_id", dir: "asc" }], reserva), lookup))).toEqual([1, 2, 3]);
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "responsavel_virado_id", dir: "desc" }], reserva), lookup))).toEqual([3, 2, 1]);
  });

  it("vazio fica por último nos dois sentidos", () => {
    const rows = [
      { id: 1, responsavel_virado_id: null },
      { id: 2, responsavel_virado_id: "t-a" },
      { id: 3, responsavel_virado_id: "t-z" }
    ];
    const lookup = { responsavel_virado_id: { "t-z": "AZ SEGUROS", "t-a": "ROBERTOAUTO" } };
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "responsavel_virado_id", dir: "desc" }]), lookup))).toEqual([2, 3, 1]);
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "responsavel_virado_id", dir: "asc" }]), lookup))).toEqual([3, 2, 1]);
  });

  it("número e data ordenam pelo valor, não pelo texto exibido", () => {
    const rows = [
      { id: 1, hodometro: 1400, data_entrada: "2026-02-10" },
      { id: 2, hodometro: 999, data_entrada: "2025-12-31" },
      { id: 3, hodometro: 100000, data_entrada: "2026-01-05" }
    ];
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "hodometro", dir: "asc" }]), {}))).toEqual([2, 1, 3]);
    expect(ids(sortFeedBlockRows(rows, alvo([{ column: "data_entrada", dir: "asc" }]), {}))).toEqual([2, 3, 1]);
  });

  it("sem ordenação devolve as linhas como vieram", () => {
    const rows = [{ id: 2 }, { id: 1 }];
    expect(sortFeedBlockRows(rows, alvo([]), {})).toBe(rows);
  });
});
