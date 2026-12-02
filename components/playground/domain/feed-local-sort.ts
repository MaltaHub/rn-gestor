import { comparePrintableValues, toDisplay } from "@/components/ui-grid/value-format";
import { normalizeFeedQuery } from "@/components/playground/domain/feed-query";
import { resolveFeedColumnValue, type PlaygroundFeedDataTarget } from "@/components/playground/domain/feed-data";

/**
 * A ordenação vale DENTRO do bloco (pedido do Kaic, 2026-12-02): a página ("2/2")
 * define QUAIS linhas são do bloco, na ordem base da tabela, e ordenar só as rearruma.
 * Assim dois blocos da mesma lista nunca repetem nem perdem linha, cada um com a sua
 * ordem. Ordena pelo valor EXIBIDO (FK expandida, coluna virtual, "Se vazio, mostrar").
 */
type Linha = Record<string, unknown>;

const ISO = /^\d{4}-\d{2}-\d{2}/;

function comparar(a: unknown, b: unknown, column: string): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  // Data: o texto exibido (dd/mm/aaaa) não ordena; o ISO ordena.
  if (typeof a === "string" && typeof b === "string" && ISO.test(a) && ISO.test(b)) return a < b ? -1 : a > b ? 1 : 0;
  return comparePrintableValues(a, b, column);
}

export function sortFeedBlockRows(
  rows: Linha[],
  target: Pick<PlaygroundFeedDataTarget, "query" | "columnFallbacks">,
  relationDisplayLookup: Record<string, Record<string, unknown>>
): Linha[] {
  const { sort } = normalizeFeedQuery(target.query);
  if (sort.length === 0) return rows;
  const valor = (row: Linha, column: string) => resolveFeedColumnValue(row, column, relationDisplayLookup, target.columnFallbacks);
  return rows
    .map((row, indice) => ({ row, indice }))
    .sort((a, b) => {
      for (const rule of sort) {
        const va = valor(a.row, rule.column);
        const vb = valor(b.row, rule.column);
        const ordem = comparar(va, vb, rule.column);
        if (ordem === 0) continue;
        // Vazio fica por último nos dois sentidos, como numa planilha.
        const temVazio = !toDisplay(va, rule.column).trim() || !toDisplay(vb, rule.column).trim();
        return rule.dir === "desc" && !temVazio ? -ordem : ordem;
      }
      return a.indice - b.indice; // estável
    })
    .map((item) => item.row);
}
