import type { PrintAnchorFilter } from "@/components/ui-grid/print-composer/types";

/**
 * Pré-filtro do template (âncora): estreita as linhas ANTES dos filtros de coluna.
 * Puro — usado pelo grid e pelo PDF do estoque no servidor (WhatsApp).
 */
export function applyAnchorFilter(
  rows: ReadonlyArray<Record<string, unknown>>,
  filter: PrintAnchorFilter | null
): Array<Record<string, unknown>> {
  if (!filter || Object.keys(filter.values).length === 0) return rows as Array<Record<string, unknown>>;
  return rows.filter((row) => {
    for (const [column, allowed] of Object.entries(filter.values)) {
      if (allowed.length === 0) continue;
      const raw = row[column];
      const literal = raw == null ? "" : String(raw);
      if (!allowed.includes(literal)) return false;
    }
    return true;
  });
}
