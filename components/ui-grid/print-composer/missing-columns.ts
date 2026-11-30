import { describeForeignColumn, foreignColumnShortLabel, parseForeignColumn } from "@/components/ui-grid/core/foreign-columns";
import type { PrintTemplateConfig } from "@/components/ui-grid/print-composer/types";
import type { PrintSortRule } from "@/components/ui-grid/print-job";
import type { SheetKey } from "@/components/ui-grid/types";

/**
 * Template de impressao que cita colunas que o grid nao tem agora (ex.: coluna
 * estrangeira removida da visao). Sem isso a coluna sumia calada do template.
 * Estrangeira valida = da para restaurar (volta ao grid e ao template); o resto
 * (coluna que saiu do schema ou do papel do usuario) so pode sair do template.
 */
export type MissingPrintColumn = {
  key: string;
  label: string;
  hint: string;
  restorable: boolean;
};

/** Toda coluna que o template usa, na ordem em que aparece (colunas primeiro). */
export function templateColumnRefs(config: PrintTemplateConfig): string[] {
  const refs = [
    ...(config.columns ?? []),
    ...Object.keys(config.filters ?? {}),
    ...Object.keys(config.displayColumnOverrides ?? {}),
    ...(config.sortRules ?? []).map((rule) => rule?.column),
    config.sortColumn,
    config.sectionColumn,
    ...(config.highlightRules ?? []).map((rule) => rule?.column)
  ];
  return Array.from(new Set(refs.filter((column): column is string => typeof column === "string" && column.length > 0)));
}

export function findMissingPrintColumns(
  sheetKey: SheetKey,
  config: PrintTemplateConfig,
  availableColumns: string[],
  labelOf: (column: string) => string | undefined
): MissingPrintColumn[] {
  const available = new Set(availableColumns);
  return templateColumnRefs(config)
    .filter((column) => !available.has(column))
    .map((column) => {
      const foreign = parseForeignColumn(sheetKey, column);
      const saved = labelOf(column);
      if (foreign) {
        return {
          key: column,
          label: saved && saved !== column ? saved : foreignColumnShortLabel(foreign),
          hint: describeForeignColumn(sheetKey, foreign),
          restorable: true
        };
      }
      return {
        key: column,
        label: saved && saved !== column ? saved : column,
        hint: "Coluna que não existe mais nesta tabela (ou que o seu papel não vê).",
        restorable: false
      };
    });
}

/**
 * Coloca `column` de volta em `current` na posicao que tinha no template: logo
 * depois da ultima coluna que o precede no template e ainda esta selecionada.
 */
export function insertInTemplateOrder(templateColumns: string[], current: string[], column: string): string[] {
  if (current.includes(column) || !templateColumns.includes(column)) return current;
  const before = templateColumns.slice(0, templateColumns.indexOf(column));
  let anchor = -1;
  for (const previous of before) {
    const index = current.indexOf(previous);
    if (index > anchor) anchor = index;
  }
  return [...current.slice(0, anchor + 1), column, ...current.slice(anchor + 1)];
}

/** Regra de ordenacao do template para a coluna, encaixada na mesma posicao relativa. */
export function insertSortRule(templateRules: PrintSortRule[], current: PrintSortRule[], column: string): PrintSortRule[] {
  const rule = templateRules.find((entry) => entry?.column === column);
  if (!rule || current.some((entry) => entry.column === column)) return current;
  const order = templateRules.map((entry) => entry.column);
  const merged = insertInTemplateOrder(order, current.map((entry) => entry.column), column);
  const byColumn = new Map(current.map((entry) => [entry.column, entry]));
  byColumn.set(column, { column, direction: rule.direction === "desc" ? "desc" : "asc" });
  return merged.map((entry) => byColumn.get(entry)).filter((entry): entry is PrintSortRule => Boolean(entry));
}
