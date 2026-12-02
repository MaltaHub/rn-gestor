import {
  DEFAULT_PRINT_HIGHLIGHT_OPACITY_PERCENT,
  mixHexColorWithWhite,
  normalizePrintHighlightOpacityPercent,
  normalizePrintHighlightRule,
  operatorNeedsValues,
  sanitizeColorHex,
  type PrintHighlightRule,
  type ResolvedPrintHighlight
} from "@/components/ui-grid/print-highlights";
import {
  comparePrintableValues,
  escapeHtml,
  normalizeBulkToken,
  toDisplay,
  toEditable
} from "@/components/ui-grid/value-format";

import {
  limitarColunasNaFolha,
  limitarLinhasPorBloco,
  type BlocoCompacto,
  type RelatorioCompacto
} from "@/lib/domain/relatorios/compacto";

type PrintRow = Record<string, unknown>;

export type PrintSortRule = {
  column: string;
  direction: "asc" | "desc";
  label?: string;
};

export type ExecutePrintJobParams = {
  title: string;
  rows: PrintRow[];
  columns: Array<{ key: string; label: string }>;
  preserveRowOrder?: boolean;
  /** @deprecated use `sortRules` */
  sortColumn?: string;
  /** @deprecated use `sortRules` */
  sortDirection?: "asc" | "desc";
  /** @deprecated use `sortRules` */
  sortLabel?: string;
  sortRules?: PrintSortRule[];
  sectionColumn?: string;
  sectionValues?: string[];
  includeOthers?: boolean;
  itemLabelPlural?: string;
  highlightRules?: PrintHighlightRule[];
  highlightOpacityPercent?: number;
  resolveValue: (row: PrintRow, column: string) => unknown;
};

export type ExecutePreparedPrintJobParams = ExecutePrintJobParams & {
  filters?: Record<string, string[]>;
};

type PrintSection = {
  title: string;
  rows: PrintRow[];
  columns: Array<{ key: string; label: string }>;
};

function matchesSelectedLiterals(value: unknown, selectedValues: string[]) {
  if (selectedValues.length === 0) return true;
  if (value == null || value === "") return false;
  return selectedValues.includes(toEditable(value));
}

export function filterRowsByPrintFilters(rows: PrintRow[], filters: Record<string, string[]>) {
  return rows.filter((row) =>
    Object.entries(filters).every(([column, selectedValues]) => matchesSelectedLiterals(row[column], selectedValues))
  );
}

export function resolvePrintFilterLiteralsFromLabels(params: {
  rows: PrintRow[];
  column: string;
  labels: string[];
  resolveValue: (row: PrintRow, column: string) => unknown;
}) {
  const wantedLabels = params.labels.map((label) => normalizeBulkToken(label)).filter(Boolean);
  const bucket = new Set<string>();

  for (const row of params.rows) {
    const rawValue = row[params.column];
    if (rawValue == null || rawValue === "") continue;

    const visibleLabel = normalizeBulkToken(toDisplay(params.resolveValue(row, params.column), params.column));
    if (!visibleLabel || !wantedLabels.includes(visibleLabel)) continue;
    bucket.add(toEditable(rawValue));
  }

  return Array.from(bucket);
}

function hexColorToRgb(value: string) {
  const sanitized = sanitizeColorHex(value, "#94a3b8");
  const hex = sanitized.slice(1);

  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16)
  };
}

function getPrintHighlightTextColor(color: string) {
  const { r, g, b } = hexColorToRgb(color);
  const luminance = (r * 299 + g * 587 + b * 114) / 1000;
  return luminance >= 150 ? "#111827" : "#ffffff";
}

function toComparablePrintValue(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const normalizedNumber = trimmed.replace(/\./g, "").replace(",", ".");
  if (/^-?\d+(\.\d+)?$/.test(normalizedNumber)) {
    return { kind: "number" as const, value: Number(normalizedNumber) };
  }

  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp) && /[-/:T]/.test(trimmed)) {
    return { kind: "date" as const, value: timestamp };
  }

  return { kind: "text" as const, value: normalizeBulkToken(trimmed) };
}

function compareComparablePrintValues(left: string, right: string) {
  const leftComparable = toComparablePrintValue(left);
  const rightComparable = toComparablePrintValue(right);

  if (!leftComparable || !rightComparable) return null;
  if (leftComparable.kind !== rightComparable.kind) return null;

  if (typeof leftComparable.value === "number" && typeof rightComparable.value === "number") {
    if (leftComparable.value === rightComparable.value) return 0;
    return leftComparable.value > rightComparable.value ? 1 : -1;
  }

  if (typeof leftComparable.value === "string" && typeof rightComparable.value === "string") {
    return leftComparable.value.localeCompare(rightComparable.value, "pt-BR", { numeric: true, sensitivity: "base" });
  }

  return null;
}

export function matchesPrintHighlightRule(
  row: PrintRow,
  rule: PrintHighlightRule,
  resolveValue: (row: PrintRow, column: string) => unknown
) {
  if (!rule.column) return false;

  const rawValue = row[rule.column];
  const visibleValue = resolveValue(row, rule.column);
  const rawText = toEditable(rawValue).trim();
  const visibleText = toDisplay(visibleValue, rule.column).trim();
  const textCandidates = Array.from(new Set([rawText, visibleText].filter(Boolean)));
  const normalizedCandidates = textCandidates.map((value) => normalizeBulkToken(value)).filter(Boolean);
  const values = rule.values ?? [];
  const normalizedValues = values.map((value) => normalizeBulkToken(value)).filter(Boolean);

  switch (rule.operator) {
    case "empty":
      return textCandidates.every((value) => !value);
    case "not_empty":
      return textCandidates.some(Boolean);
    case "eq":
      return normalizedValues.length > 0 && normalizedValues.some((value) => normalizedCandidates.includes(value));
    case "neq":
      return (
        normalizedValues.length > 0 &&
        textCandidates.some(Boolean) &&
        normalizedValues.every((value) => !normalizedCandidates.includes(value))
      );
    case "contains":
      return (
        normalizedValues.length > 0 &&
        normalizedValues.some((value) => normalizedCandidates.some((candidate) => candidate.includes(value)))
      );
    case "not_contains":
      return (
        normalizedValues.length > 0 &&
        textCandidates.some(Boolean) &&
        normalizedValues.every((value) => normalizedCandidates.every((candidate) => !candidate.includes(value)))
      );
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return (
        values.length > 0 &&
        textCandidates.some((candidate) =>
          values.some((value) => {
            const comparison = compareComparablePrintValues(candidate, value);
            if (comparison == null) return false;
            if (rule.operator === "gt") return comparison > 0;
            if (rule.operator === "gte") return comparison >= 0;
            if (rule.operator === "lt") return comparison < 0;
            return comparison <= 0;
          })
        )
      );
    default:
      return false;
  }
}

function resolvePrintHighlightMatches(
  row: PrintRow,
  rules: PrintHighlightRule[],
  resolveValue: (row: PrintRow, column: string) => unknown
): ResolvedPrintHighlight[] {
  return rules
    .filter((rule) => matchesPrintHighlightRule(row, rule, resolveValue))
    .map((rule) => ({ ...rule, values: rule.values ?? [] }));
}

function buildPrintHighlightBackground(colors: string[], opacityPercent = DEFAULT_PRINT_HIGHLIGHT_OPACITY_PERCENT) {
  if (colors.length === 0) {
    return {
      backgroundColor: "",
      backgroundImage: "",
      textColor: ""
    };
  }

  const colorStrength = normalizePrintHighlightOpacityPercent(opacityPercent) / 100;
  const fillColors = colors.map((color) =>
    mixHexColorWithWhite(sanitizeColorHex(color, "#94a3b8"), colorStrength)
  );
  const leadColor = fillColors[0] ?? "#94a3b8";
  const step = 100 / fillColors.length;

  if (fillColors.length === 1) {
    return {
      backgroundColor: leadColor,
      backgroundImage: "",
      textColor: getPrintHighlightTextColor(leadColor)
    };
  }

  const stops = fillColors
    .flatMap((color, index) => {
      const start = Number((step * index).toFixed(3));
      const end = Number((step * (index + 1)).toFixed(3));
      return [`${color} ${start}%`, `${color} ${end}%`];
    })
    .join(", ");

  return {
    backgroundColor: leadColor,
    backgroundImage: `linear-gradient(180deg, ${stops})`,
    textColor: getPrintHighlightTextColor(leadColor)
  };
}

export type PrintHtmlOptions = {
  /** Momento impresso no cabeçalho (padrão: agora). */
  now?: Date;
  /** Fuso do cabeçalho: no servidor (UTC) passe "America/Sao_Paulo". */
  timeZone?: string;
};

/** Linhas ordenadas, seções e destaques: a mesma montagem para o layout padrão e o compacto. */
export function preparePrintSections(params: ExecutePrintJobParams) {
  if (params.columns.length === 0) {
    throw new Error("Selecione ao menos uma coluna para imprimir.");
  }
  if (params.rows.length === 0) {
    throw new Error("Nao ha linhas disponiveis para gerar a tabela.");
  }

  const sections: PrintSection[] = [];
  const baseTitle = params.title.trim();
  const sortedRows = [...params.rows];
  const sectionColumn = params.sectionColumn ?? "";
  const sectionValues = params.sectionValues ?? [];
  const includeOthers = params.includeOthers ?? false;
  const preserveRowOrder = params.preserveRowOrder ?? false;
  const sortColumn = params.sortColumn ?? "";
  const sortDirection = params.sortDirection ?? "asc";
  // sortRules tem precedencia. Quando ausente, mantemos compat com sortColumn/sortDirection.
  const sortRules: PrintSortRule[] = preserveRowOrder
    ? []
    : Array.isArray(params.sortRules) && params.sortRules.length > 0
      ? params.sortRules.filter((rule) => rule.column).map((rule) => ({ ...rule, direction: rule.direction === "desc" ? "desc" : "asc" }))
      : sortColumn
        ? [{ column: sortColumn, direction: sortDirection === "desc" ? "desc" : "asc", label: params.sortLabel ?? sortColumn }]
        : [];
  const columnLabelMap = new Map(params.columns.map((column) => [column.key, column.label]));
  const sortLabelFor = (rule: PrintSortRule) => rule.label ?? columnLabelMap.get(rule.column) ?? rule.column;
  const itemLabelPlural = params.itemLabelPlural?.trim() || "registros";
  const highlightOpacityPercent = normalizePrintHighlightOpacityPercent(
    params.highlightOpacityPercent ?? DEFAULT_PRINT_HIGHLIGHT_OPACITY_PERCENT
  );
  const totalLabel = (count: number) => `Total de ${itemLabelPlural}: ${count}`;
  const highlightRules = (params.highlightRules ?? [])
    .map((rule, index) => normalizePrintHighlightRule(rule, index))
    .filter((rule) => rule.column && rule.label && (!operatorNeedsValues(rule.operator) || (rule.values?.length ?? 0) > 0));
  const rowHighlightMatches = new WeakMap<PrintRow, ResolvedPrintHighlight[]>();
  const localColumn = params.columns.find((column) => column.key === "local") ?? { key: "local", label: "Local" };
  const resolveSectionColumns = (rows: PrintRow[], includeLocal: boolean) => {
    if (!includeLocal) return params.columns;
    if (params.columns.some((column) => column.key === "local")) return params.columns;
    if (!rows.some((row) => row.local != null && row.local !== "")) return params.columns;
    return [...params.columns, localColumn];
  };

  if (sortRules.length > 0) {
    sortedRows.sort((left, right) => {
      for (const rule of sortRules) {
        const order = comparePrintableValues(
          params.resolveValue(left, rule.column),
          params.resolveValue(right, rule.column),
          rule.column
        );
        if (order !== 0) return rule.direction === "desc" ? order * -1 : order;
      }
      return 0;
    });
  }

  for (const row of sortedRows) {
    const matches = resolvePrintHighlightMatches(row, highlightRules, params.resolveValue);
    rowHighlightMatches.set(row, matches);
  }

  if (!sectionColumn) {
    sections.push({ title: baseTitle, rows: sortedRows, columns: params.columns });
  } else {
    const grouped = new Map<string, { label: string; rows: PrintRow[] }>();
    for (const row of sortedRows) {
      const rawValue = row[sectionColumn];
      const literal = rawValue == null || rawValue === "" ? "__empty__" : String(rawValue);
      const label =
        rawValue == null || rawValue === "" ? "(vazio)" : toDisplay(params.resolveValue(row, sectionColumn), sectionColumn);
      const bucket = grouped.get(literal) ?? { label, rows: [] };
      bucket.rows.push(row);
      grouped.set(literal, bucket);
    }

    for (const literal of sectionValues) {
      const bucket = grouped.get(literal);
      if (!bucket || bucket.rows.length === 0) continue;
      sections.push({
        title: `${baseTitle} - ${bucket.label}`,
        rows: bucket.rows,
        columns: params.columns
      });
    }

    if (includeOthers) {
      const handled = new Set(sectionValues);
      const otherRows = sortedRows.filter((row) => {
        const rawValue = row[sectionColumn];
        const literal = rawValue == null || rawValue === "" ? "__empty__" : String(rawValue);
        return !handled.has(literal);
      });

      if (otherRows.length > 0) {
        sections.push({
          title: `${baseTitle} - Outros`,
          rows: otherRows,
          columns: resolveSectionColumns(otherRows, true)
        });
      }
    }
  }

  return { baseTitle, sortedRows, sections, sortRules, sortLabelFor, sectionColumn, totalLabel, rowHighlightMatches, highlightRules, highlightOpacityPercent };
}

/**
 * HTML completo da impressão (o mesmo do botão de impressão do grid). Puro: roda no
 * navegador (executePrintJob) e no servidor (PDF do estoque pelo WhatsApp).
 */
export function buildPrintableHtml(params: ExecutePrintJobParams, options: PrintHtmlOptions = {}): string {
  const { baseTitle, sortedRows, sections, sortRules, sortLabelFor, sectionColumn, totalLabel, rowHighlightMatches, highlightRules, highlightOpacityPercent } =
    preparePrintSections(params);
  const printedAtDate = options.now ?? new Date();
  const printedAt = `${printedAtDate.toLocaleDateString("pt-BR", { timeZone: options.timeZone })} - ${printedAtDate.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: options.timeZone
  })}`;
  const sortIndexesHtml =
    sortRules.length > 0
      ? `<div class="print-section-indexes">${sortRules
          .map(
            (rule, index) =>
              `<span class="print-section-index"><span class="print-section-index-pos">${index + 1}</span>${escapeHtml(sortLabelFor(rule))}<span class="print-section-index-arrow">${rule.direction === "desc" ? "↓" : "↑"}</span></span>`
          )
          .join("")}</div>`
      : "";

  const htmlSections = sections
    .filter((section) => section.rows.length > 0)
    .map((section) => {
      const head = section.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join("");
      const colspan = section.columns.length;
      const sectionTotal = sectionColumn ? `<div class="print-section-total">${escapeHtml(totalLabel(section.rows.length))}</div>` : "";
      const body = section.rows
        .map((row) => {
          const highlightMatches = rowHighlightMatches.get(row) ?? [];
          const highlightBackground = buildPrintHighlightBackground(
            highlightMatches.map((match) => match.color),
            highlightOpacityPercent
          );
          const cells = section.columns
            .map((column) => {
              const visibleValue = params.resolveValue(row, column.key);
              const cellValue = escapeHtml(toDisplay(visibleValue, column.key));

              if (highlightMatches.length > 0) {
                const tdStyles = [
                  `color: ${highlightBackground.textColor} !important`,
                  `background-color: ${highlightBackground.backgroundColor} !important`,
                  highlightBackground.backgroundImage ? `background-image: ${highlightBackground.backgroundImage} !important` : "",
                  "background-repeat: no-repeat !important",
                  "background-size: 100% 100% !important",
                  "-webkit-print-color-adjust: exact !important",
                  "print-color-adjust: exact !important",
                  "color-adjust: exact !important",
                  "forced-color-adjust: none !important"
                ]
                  .filter(Boolean)
                  .join("; ");
                return `<td class="is-highlighted-cell" bgcolor="${highlightBackground.backgroundColor}" style="${tdStyles}"><div class="print-highlight-cell-shell"><span class="print-highlight-cell-text">${cellValue}</span></div></td>`;
              }

              return `<td>${cellValue}</td>`;
            })
            .join("");
          return `<tr${highlightMatches.length > 0 ? ` class="is-highlighted"` : ""}>${cells}</tr>`;
        })
        .join("");

      // Section head e column head ficam DENTRO do thead. thead com display:
      // table-header-group repete em cada pagina quando a tabela quebra.
      return `
        <section class="print-section">
          <div class="print-table-shell">
            <table>
              <thead>
                <tr class="print-section-head-row">
                  <th colspan="${colspan}" class="print-section-head-cell">
                    <div class="print-section-head">
                      <div class="print-section-title">${escapeHtml(section.title)}</div>
                      ${sortIndexesHtml}
                      ${sectionTotal}
                    </div>
                  </th>
                </tr>
                <tr class="print-column-head-row">${head}</tr>
              </thead>
              <tbody>${body}</tbody>
            </table>
          </div>
        </section>
      `;
    })
    .join("");

  const highlightLegend =
    highlightRules.length > 0
      ? `
          <div class="print-highlight-legend">
            ${highlightRules
              .map((rule) => {
                const swatchColor = mixHexColorWithWhite(rule.color, highlightOpacityPercent / 100);
                return `
                  <div class="print-highlight-legend-item">
                    <span class="print-highlight-swatch" style="--swatch-color: ${swatchColor}; background: ${swatchColor} !important; border-color: ${swatchColor} !important;" aria-hidden="true"></span>
                    <span class="print-highlight-legend-label">${escapeHtml(rule.label)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        `
      : "";

  return `<!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(baseTitle)}</title>
        <style>
          @page { margin: 4mm; }
          * { box-sizing: border-box; }
          html, body {
            width: 100%;
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #183126;
            font-size: 12px;
            font-family: "Segoe UI", Arial, sans-serif;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            padding: 0;
          }
          .print-actions {
            position: fixed;
            top: 8px;
            right: 8px;
            z-index: 9999;
            display: flex;
            align-items: center;
            gap: 8px;
          }
          .print-action-button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 40px;
            height: 34px;
            padding: 0 12px;
            border: 1px solid #c9d6cf;
            background: #ffffff;
            color: #173527;
            font-size: 13px;
            font-weight: 700;
            line-height: 1;
            cursor: pointer;
          }
          .print-action-button:hover {
            background: #f3f7f4;
          }
          .print-action-button.is-close {
            min-width: 34px;
            padding: 0;
            font-size: 16px;
          }
          .print-shell {
            display: block;
            padding: 0;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-meta {
            display: block;
            margin: 0;
            padding: 0;
            margin-bottom: 4px;
          }
          .print-meta-head {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 12px;
          }
          .print-meta h1 {
            margin: 0;
            padding: 0 0 2px;
            font-size: 22px;
            line-height: 1.1;
            color: #173527;
          }
          .print-meta-badges {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 6px;
          }
          .print-meta-badge {
            padding: 4px 8px;
            border: 1px solid #d8e2dc;
            background: #f7faf8;
            color: #436354;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.02em;
            white-space: nowrap;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-highlight-legend {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 2px;
          }
          .print-highlight-legend-item {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 8px;
            border: 1px solid #d8e2dc;
            background: #f7faf8;
            color: #436354;
            font-size: 10px;
            font-weight: 700;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-highlight-swatch {
            --swatch-color: #94a3b8;
            width: 10px;
            height: 10px;
            flex: none;
            display: inline-block;
            border-radius: 999px;
            background: var(--swatch-color) !important;
            box-shadow: inset 0 0 0 100vmax var(--swatch-color) !important;
            border: 1px solid var(--swatch-color);
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
            forced-color-adjust: none !important;
          }
          .print-highlight-legend-label {
            color: #173527;
          }
          .print-section {
            margin: 0;
            margin-bottom: 4px;
          }
          .print-section-head-cell {
            padding: 0 !important;
            border: 0 !important;
            background: #1f5a43 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-section-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px;
            padding: 6px;
            border-radius: 0;
            background: #1f5a43;
            color: #ffffff;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-section-title {
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.02em;
          }
          .print-section-total {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.02em;
            white-space: nowrap;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-section-indexes {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 4px;
            align-items: center;
          }
          .print-section-index {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 6px;
            background: rgba(255, 255, 255, 0.18);
            border: 1px solid rgba(255, 255, 255, 0.35);
            border-radius: 999px;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.02em;
            color: #ffffff;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-section-index-pos {
            display: inline-grid;
            place-items: center;
            min-width: 14px;
            height: 14px;
            border-radius: 999px;
            background: #ffffff;
            color: #1f5a43;
            font-size: 9px;
            font-weight: 800;
          }
          .print-section-index-arrow {
            font-size: 11px;
            line-height: 1;
          }
          .print-table-shell {
            border: 1px solid #d8e2dc;
            border-radius: 0;
            overflow: visible;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          table { width: 100%; border-collapse: collapse; table-layout: auto; }
          thead { display: table-header-group; }
          tbody tr:nth-child(odd):not(.is-highlighted) { background: #ffffff; }
          tbody tr:nth-child(even):not(.is-highlighted) {
            background: #edf0ee;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          th, td {
            padding: 6px 0 0 6px;
            border: 0;
            text-align: left;
            vertical-align: top;
            font-size: 12px;
            line-height: 1.2;
            white-space: nowrap;
            font-weight: 600;
          }
          thead th {
            padding-top: 6px;
            padding-bottom: 6px;
            color: #436354;
            font-size: 12px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            background: #f7faf8;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          td.is-highlighted-cell {
            padding: 0;
            position: relative;
            overflow: hidden;
          }
          .print-highlight-cell-shell {
            position: relative;
            display: block;
            width: 100%;
            min-height: 100%;
            padding: 6px 0 0 6px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
            forced-color-adjust: none !important;
          }
          .print-highlight-cell-text {
            position: relative;
            display: block;
          }
          tr.is-highlighted td {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
            forced-color-adjust: none !important;
          }
          tr { break-inside: avoid; page-break-inside: avoid; }
          @media print {
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
              forced-color-adjust: none !important;
            }
            html, body {
              width: 100%;
              margin: 0;
              padding: 0;
            }
            .print-actions {
              display: none !important;
            }
          }
        </style>
      </head>
      <body>
        <div class="print-actions" aria-hidden="false">
          <button type="button" class="print-action-button" onclick="window.focus(); window.print();">Imprimir</button>
          <button type="button" class="print-action-button is-close" onclick="window.close();" aria-label="Fechar">x</button>
        </div>
        <main class="print-shell">
          <header class="print-meta">
            <div class="print-meta-head">
              <h1>${escapeHtml(baseTitle)}</h1>
              <div class="print-meta-badges">
                <span class="print-meta-badge">${escapeHtml(printedAt)}</span>
                <span class="print-meta-badge">${escapeHtml(totalLabel(sortedRows.length))}</span>
              </div>
            </div>
            ${highlightLegend}
          </header>
          ${htmlSections}
        </main>
      </body>
    </html>`;
}

export type PendingPrintWindow = { write: (html: string) => void; fail: (message: string) => void };

/**
 * Abre a janela de impressão JÁ (no clique: depois de um `await` o navegador
 * bloqueia o pop-up) e escreve o HTML quando ele ficar pronto.
 */
export function openPendingPrintWindow(loadingText = "Montando a impressão…"): PendingPrintWindow {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    throw new Error("Nao foi possivel abrir a janela de impressao. Libere os pop-ups deste site.");
  }
  try {
    printWindow.opener = null;
  } catch {
    // Navegadores que expõem opener como somente leitura.
  }
  printWindow.document.open();
  printWindow.document.write(
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Impressão</title></head><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#475569">${escapeHtml(loadingText)}</body></html>`
  );
  printWindow.document.close();

  return {
    write(html: string) {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      window.setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 300);
    },
    fail(message: string) {
      printWindow.document.body.textContent = message;
    }
  };
}

export async function executePrintJob(params: ExecutePrintJobParams) {
  const printableHtml = buildPrintableHtml(params);
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    throw new Error("Nao foi possivel abrir a janela de impressao.");
  }

  try {
    printWindow.opener = null;
  } catch {
    // Ignore browsers that expose opener as read-only.
  }

  let printTriggered = false;
  const triggerPrint = () => {
    if (printTriggered) return;
    printTriggered = true;

    window.setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 80);
  };

  if (typeof printWindow.addEventListener === "function") {
    printWindow.addEventListener("load", triggerPrint, { once: true });
  }

  printWindow.document.open();
  printWindow.document.write(printableHtml);
  printWindow.document.close();
  window.setTimeout(triggerPrint, 250);
}

export async function executePreparedPrintJob(params: ExecutePreparedPrintJobParams) {
  const filteredRows = filterRowsByPrintFilters(params.rows, params.filters ?? {});

  await executePrintJob({
    title: params.title,
    rows: filteredRows,
    columns: params.columns,
    preserveRowOrder: params.preserveRowOrder,
    sortColumn: params.sortColumn,
    sortDirection: params.sortDirection,
    sortLabel: params.sortLabel,
    sortRules: params.sortRules,
    sectionColumn: params.sectionColumn,
    sectionValues: params.sectionValues,
    includeOthers: params.includeOthers,
    itemLabelPlural: params.itemLabelPlural,
    highlightRules: params.highlightRules,
    highlightOpacityPercent: params.highlightOpacityPercent,
    resolveValue: params.resolveValue
  });
}

export type CompactPrintOptions = Pick<RelatorioCompacto, "colunasNaFolha" | "linhasPorBloco" | "orientacao">;

/**
 * A mesma impressão do grid (colunas, ordem, separação, destaques) no LAYOUT
 * COMPACTO do Playground: cada seção vira um bloco "N Valor" e os blocos fluem
 * em colunas na folha. Opcional — o layout padrão continua o de sempre.
 */
export function buildCompactPrintReport(params: ExecutePrintJobParams, options: CompactPrintOptions): RelatorioCompacto {
  const { baseTitle, sortedRows, sections, sectionColumn, totalLabel, rowHighlightMatches, highlightRules, highlightOpacityPercent } =
    preparePrintSections(params);
  const prefixo = `${baseTitle} - `;

  const blocos: BlocoCompacto[] = sections
    .filter((section) => section.rows.length > 0)
    .map((section) => {
      const celulas = section.rows.map((row) => section.columns.map((column) => toDisplay(params.resolveValue(row, column.key), column.key)));
      // A coluna de texto mais longo ocupa a sobra (e corta com "…").
      const maiorTexto = section.columns.map((_, index) => Math.max(0, ...celulas.map((linha) => linha[index]?.length ?? 0)));
      const expandir = maiorTexto.indexOf(Math.max(...maiorTexto));
      const titulo = section.title.startsWith(prefixo) ? section.title.slice(prefixo.length) : section.title;
      return {
        titulo: sectionColumn ? `${section.rows.length} ${titulo}` : `${titulo} (${section.rows.length})`,
        colunas: section.columns.map((column, index) => ({
          label: column.label,
          expandir: index === expandir,
          alinhar: section.rows.some((row) => typeof row[column.key] === "number") ? ("direita" as const) : undefined
        })),
        linhas: section.rows.map((row, index) => {
          const match = rowHighlightMatches.get(row)?.[0];
          return {
            celulas: celulas[index],
            destaque: match ? mixHexColorWithWhite(sanitizeColorHex(match.color, "#94a3b8"), highlightOpacityPercent / 100) : null
          };
        })
      };
    });

  return {
    titulo: baseTitle,
    resumo: [totalLabel(sortedRows.length)],
    blocos,
    colunasNaFolha: limitarColunasNaFolha(options.colunasNaFolha),
    linhasPorBloco: limitarLinhasPorBloco(options.linhasPorBloco),
    orientacao: options.orientacao === "paisagem" ? "paisagem" : "retrato",
    legenda: highlightRules.map((rule) => ({ cor: mixHexColorWithWhite(rule.color, highlightOpacityPercent / 100), label: rule.label }))
  };
}
