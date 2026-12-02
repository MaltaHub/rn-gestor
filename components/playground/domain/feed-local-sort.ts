import { getGridTableConfig } from "@/lib/api/grid-config";
import { comparePrintableValues, toDisplay } from "@/components/ui-grid/value-format";
import { normalizeFeedQuery } from "@/components/playground/domain/feed-query";
import { resolveFeedColumnValue, type PlaygroundFeedDataTarget } from "@/components/playground/domain/feed-data";

/**
 * Ordenação que o SERVIDOR não sabe fazer: coluna virtual (ex.: documentos.placa,
 * calculada depois da busca), FK expandida (o banco ordenaria pelo id, não pelo
 * nome exibido) ou coluna com "Se vazio, mostrar". Nesses casos o alimentador busca
 * as linhas filtradas SEM ordem, ordena pelo VALOR EXIBIDO (igual ao grid) e pagina.
 */
type Linha = Record<string, unknown>;

export function feedNeedsLocalSort(target: Pick<PlaygroundFeedDataTarget, "table" | "query" | "displayColumnOverrides" | "columnFallbacks">): boolean {
  const sort = normalizeFeedQuery(target.query).sort;
  if (sort.length === 0) return false;
  const sortable = new Set(getGridTableConfig(target.table)?.sortableColumns ?? []);
  return sort.some(
    (rule) =>
      !sortable.has(rule.column) ||
      Boolean(target.displayColumnOverrides?.[rule.column]) ||
      Boolean(target.columnFallbacks?.[rule.column])
  );
}

/** Ordena todas as linhas pelo valor exibido e devolve só a página do alimentador. */
export function sortAndPageFeedRows(
  rows: Linha[],
  target: Pick<PlaygroundFeedDataTarget, "query" | "columnFallbacks">,
  relationDisplayLookup: Record<string, Record<string, unknown>>
): Linha[] {
  const query = normalizeFeedQuery(target.query);
  const valor = (row: Linha, column: string) => resolveFeedColumnValue(row, column, relationDisplayLookup, target.columnFallbacks);
  const ordenadas = rows
    .map((row, indice) => ({ row, indice }))
    .sort((a, b) => {
      for (const rule of query.sort) {
        const va = valor(a.row, rule.column);
        const vb = valor(b.row, rule.column);
        const ordem = comparePrintableValues(va, vb, rule.column);
        if (ordem === 0) continue;
        // Vazio fica por último nos dois sentidos (como numa planilha): invertido, ele ia
        // para o topo da página 1 e sumia dos blocos que mostram a página 2.
        const temVazio = !toDisplay(va, rule.column).trim() || !toDisplay(vb, rule.column).trim();
        return rule.dir === "desc" && !temVazio ? -ordem : ordem;
      }
      return a.indice - b.indice; // estável
    })
    .map((item) => item.row);
  const inicio = (Math.max(1, query.page) - 1) * query.pageSize;
  return ordenadas.slice(inicio, inicio + query.pageSize);
}
