import type { GridFilters, GridListPayload, SheetKey, SortRule } from "@/components/ui-grid/types";
import {
  RELATION_BY_SHEET_COLUMN,
  resolveDisplayValueFromLookup,
  type RelationRef
} from "@/components/ui-grid/core/grid-rules";
import {
  buildParentFeedQueryExcludingFragments,
  normalizeAnchorFilterColumns,
  normalizeFeedQuery
} from "@/components/playground/domain/feed-query";
import {
  getFeedFragmentColumnLabels,
  getFeedFragmentColumns,
  getEffectiveFragmentLiterals,
  getFeedFragmentDisplayColumnOverrides,
  getFragmentValueLiterals
} from "@/components/playground/domain/feed-fragments";
import {
  isProchColumnId,
  type GridPosition,
  type PlaygroundCell,
  type PlaygroundCellStyle,
  type PlaygroundFeed,
  type PlaygroundFeedFragment,
  type PlaygroundFeedQuery,
  type PlaygroundFragmentNameRule,
  type PlaygroundProchColumn
} from "@/components/playground/types";
import { getEffectiveColumnStyles } from "@/components/playground/domain/cell-style";
import { buildNameRuleRelation, buildNameRuleTargetQuery } from "@/components/playground/domain/name-rule";
import { splitFeedFilters } from "@/components/playground/domain/feed-local-filter";
import type { FilterRelation } from "@/components/ui-grid/core/filter-predicate";

export type PlaygroundFeedDataTargetKind = "feed" | "fragment";

export type PlaygroundFeedDataTarget = {
  id: string;
  feedId: string;
  fragmentId?: string;
  kind: PlaygroundFeedDataTargetKind;
  table: SheetKey;
  title?: string;
  position: GridPosition;
  columns: string[];
  columnLabels: Record<string, string>;
  query: PlaygroundFeedQuery;
  displayColumnOverrides: Record<string, string>;
  /** Estilo por coluna (formatacao por area dinamica). Fragmentos ja recebem o efetivo (pai + proprio). */
  columnStyles: Record<string, PlaygroundCellStyle>;
  showPaginationInHeader: boolean;
  /** A página é o índice do bloco: ordem e filtros (fora os da base) valem só nas linhas dela. */
  pageIndexed: boolean;
  hideColumnHeader: boolean;
  lockedFilterColumns: string[];
  prochColumns: PlaygroundProchColumn[];
  /** Fragmento com titulo ancorado: texto exibido na celula logo acima do canto. */
  anchoredTitle?: string;
  /** "Se vazio, mostrar": coluna -> coluna reserva (fragmentos herdam do pai). */
  columnFallbacks?: Record<string, string>;
};

function isEmptyFeedValue(value: unknown) {
  return value == null || (typeof value === "string" && value.trim() === "");
}

/**
 * Valor exibido de uma coluna do alimentador: o da propria coluna (com a FK expandida)
 * ou, se vier vazio, o da coluna reserva ("Se vazio, mostrar"). So um nivel de reserva.
 */
export function resolveFeedColumnValue(
  row: Record<string, unknown>,
  column: string,
  relationDisplayLookup: Record<string, Record<string, unknown>>,
  columnFallbacks: Record<string, string> = {}
): unknown {
  const value = resolveDisplayValueFromLookup(row, column, relationDisplayLookup);
  const fallback = columnFallbacks[column];
  if (!fallback || fallback === column || !isEmptyFeedValue(value)) return value;
  return resolveDisplayValueFromLookup(row, fallback, relationDisplayLookup);
}

/** Celula do titulo ancorado (linha de cima, mesma coluna do canto). Null sem titulo ou na linha 1. */
export function getAnchoredTitleCell(target: Pick<PlaygroundFeedDataTarget, "anchoredTitle" | "position">) {
  if (!target.anchoredTitle || target.position.row <= 0) return null;
  return { row: target.position.row - 1, col: target.position.col };
}

/** Chave estavel para indexacao do lookup de PROCH. */
export function buildProchLookupKey(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

/** Indexa linhas em Map<chave, valor> para a tabela alvo do PROCH. */
export function buildProchValueMap(
  rows: Array<Record<string, unknown>>,
  keyColumn: string,
  valueColumn: string
): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const row of rows) {
    const key = buildProchLookupKey(row[keyColumn]);
    if (!key) continue;
    if (!map.has(key)) map.set(key, row[valueColumn]);
  }
  return map;
}

/** Dedup de fetch HTTP: chave por (tabela, coluna-chave). */
export function buildProchFetchKey(column: PlaygroundProchColumn): string {
  return `${column.lookupTable}::${column.lookupKeyColumn}`;
}

/**
 * Identidade do Map<chave, valor> entregue ao render. Inclui a coluna-valor E a
 * expansao escolhida — trocar a expansao muda o conteudo do mapa, entao precisa
 * mudar a chave, senao o render reaproveita o mapa antigo.
 */
export function buildProchMapKey(column: PlaygroundProchColumn): string {
  const expansion = column.lookupValueDisplayColumn ?? "";
  return `${column.lookupTable}::${column.lookupKeyColumn}::${column.lookupValueColumn}::${expansion}`;
}

/**
 * FK da coluna-valor do PROCH, quando existe. E o que habilita "Expandir FK" no
 * resultado: sem isto, um PROCH que traz outra FK mostra o id cru na celula.
 */
export function resolveProchValueRelation(column: PlaygroundProchColumn): RelationRef | null {
  if (!column.lookupTable || !column.lookupValueColumn) return null;
  return RELATION_BY_SHEET_COLUMN[column.lookupTable]?.[column.lookupValueColumn] ?? null;
}

/** True quando a coluna tem FK no resultado E uma expansao escolhida. */
export function hasProchValueExpansion(column: PlaygroundProchColumn): boolean {
  return Boolean(column.lookupValueDisplayColumn) && Boolean(resolveProchValueRelation(column));
}

/**
 * Troca os ids do mapa de valores pelos rotulos da tabela apontada pela FK.
 * Valor sem correspondencia fica como estava — melhor mostrar o id do que vazio.
 */
export function expandProchValueMap(
  valueMap: Map<string, unknown>,
  labelByKey: Map<string, unknown> | Record<string, unknown>
): Map<string, unknown> {
  const readLabel =
    labelByKey instanceof Map
      ? (key: string) => labelByKey.get(key)
      : (key: string) => (key in labelByKey ? labelByKey[key] : undefined);

  const expanded = new Map<string, unknown>();
  for (const [key, rawValue] of valueMap) {
    const lookupKey = buildProchLookupKey(rawValue);
    const label = lookupKey ? readLabel(lookupKey) : undefined;
    expanded.set(key, label === undefined ? rawValue : label);
  }
  return expanded;
}

export type PlaygroundFeedDataRecord = {
  targetId: string;
  requestKey: string;
  rows: Array<Record<string, unknown>>;
  totalRows: number;
  status: "idle" | "loading" | "ready" | "error";
  loadedAt?: string;
  error?: string;
};

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, stableValue(entry)])
    );
  }

  return value;
}

export function stableStringify(value: unknown) {
  return JSON.stringify(stableValue(value));
}

function normalizeFeedPosition(feed: PlaygroundFeed): GridPosition {
  return {
    row: Math.max(0, Math.round(feed.position?.row ?? feed.targetRow ?? 0)),
    col: Math.max(0, Math.round(feed.position?.col ?? feed.targetCol ?? 0))
  };
}

function normalizeFragmentPosition(fragment: PlaygroundFeedFragment): GridPosition {
  return {
    row: Math.max(0, Math.round(fragment.position?.row ?? 0)),
    col: Math.max(0, Math.round(fragment.position?.col ?? 0))
  };
}

export function buildParentFeedDataQuery(feed: PlaygroundFeed) {
  const fragmentsByColumn = new Map<string, string[]>();
  const nameRuleExclusions: FilterRelation[] = [];

  for (const fragment of feed.fragments) {
    // Fragmentos por fatia de linhas nao excluem nada do pai (nao tem coluna).
    if (fragment.kind === "rows" || !fragment.sourceColumn) continue;
    // "Por nome": o pai exclui pela MESMA regra, negada e reavaliada a cada busca
    // (valor novo que case a chave some do pai e aparece no fragmento).
    if (fragment.kind === "name") {
      const exclusion = fragment.nameRule
        ? buildNameRuleRelation({ table: feed.table, sourceColumn: fragment.sourceColumn, rule: fragment.nameRule, negate: true })
        : null;
      if (exclusion) nameRuleExclusions.push(exclusion);
      continue;
    }
    const current = fragmentsByColumn.get(fragment.sourceColumn) ?? [];
    current.push(fragment.valueLiteral);
    fragmentsByColumn.set(fragment.sourceColumn, current);
  }

  let query = normalizeFeedQuery(feed.query);

  for (const [sourceColumn, valueLiterals] of fragmentsByColumn.entries()) {
    query = buildParentFeedQueryExcludingFragments({
      parentQuery: query,
      sourceColumn,
      valueLiterals
    });
  }

  if (nameRuleExclusions.length > 0) {
    query = { ...query, relationFilters: [...(query.relationFilters ?? []), ...nameRuleExclusions] };
  }

  return query;
}

function getParentLockedFilterColumns(feed: PlaygroundFeed) {
  const query = normalizeFeedQuery(feed.query);

  return Array.from(
    new Set([
      ...feed.fragments.map((fragment) => fragment.sourceColumn),
      ...normalizeAnchorFilterColumns(query, feed.anchorFilterColumns)
    ])
  );
}

/**
 * Anchor filters on the parent feed must also apply to its fragments, with the
 * same lock semantics. Parent wins over any conflicting expression the fragment
 * may carry (an anchor is a structural constraint on the parent's data set).
 */
function applyParentAnchorToFragmentQuery(
  parent: PlaygroundFeed,
  fragmentQuery: PlaygroundFeedQuery
): { query: PlaygroundFeedQuery; anchorColumns: string[] } {
  const parentQuery = normalizeFeedQuery(parent.query);
  const anchorColumns = normalizeAnchorFilterColumns(parentQuery, parent.anchorFilterColumns);
  if (anchorColumns.length === 0) {
    return { query: fragmentQuery, anchorColumns };
  }

  const filters: GridFilters = { ...fragmentQuery.filters };
  for (const column of anchorColumns) {
    const parentExpression = parentQuery.filters[column];
    if (parentExpression && parentExpression.trim().length > 0) {
      filters[column] = parentExpression;
    }
  }

  return {
    query: { ...fragmentQuery, filters },
    anchorColumns
  };
}

/**
 * Constroi o data-target do alimentador PAI a partir do feed. Extraido para que
 * o dialog de fragmentar possa derivar um target efemero quando o pai esta oculto
 * (nesse caso ele nao entra em `buildPlaygroundFeedDataTargets`, pois nao deve ser
 * renderizado no grid — mas o dialog ainda precisa da tabela/query/colunas dele).
 */
export function buildParentFeedDataTarget(feed: PlaygroundFeed): PlaygroundFeedDataTarget {
  return {
    id: feed.id,
    feedId: feed.id,
    kind: "feed",
    table: feed.table,
    title: feed.title,
    position: normalizeFeedPosition(feed),
    columns: feed.columns,
    columnLabels: feed.columnLabels,
    query: buildParentFeedDataQuery(feed),
    displayColumnOverrides: feed.displayColumnOverrides,
    columnStyles: feed.columnStyles ?? {},
    showPaginationInHeader: feed.showPaginationInHeader === true,
    pageIndexed: feed.showPaginationInHeader === true,
    hideColumnHeader: feed.hideColumnHeader === true,
    lockedFilterColumns: getParentLockedFilterColumns(feed),
    prochColumns: feed.prochColumns ?? [],
    columnFallbacks: feed.columnFallbacks ?? {}
  };
}

/**
 * Query que o fragmento de fato executa. Por nome: a regra e remontada com a
 * precedencia (por valor > por nome anterior > este), reavaliada a cada busca.
 */
function buildFragmentExecutableQuery(feed: PlaygroundFeed, fragment: PlaygroundFeedFragment, fragmentIndex: number) {
  const query = normalizeFeedQuery(fragment.query);
  if (fragment.kind !== "name" || !fragment.nameRule || !fragment.sourceColumn) return query;

  const sameColumn = feed.fragments.filter((item) => item.sourceColumn === fragment.sourceColumn);
  return buildNameRuleTargetQuery({
    table: feed.table,
    sourceColumn: fragment.sourceColumn,
    rule: fragment.nameRule,
    query,
    takenLiterals: Array.from(getEffectiveFragmentLiterals(sameColumn, fragment.sourceColumn)),
    earlierRules: feed.fragments
      .slice(0, fragmentIndex)
      .filter((item) => item.kind === "name" && item.nameRule && item.sourceColumn === fragment.sourceColumn)
      .map((item) => item.nameRule as PlaygroundFragmentNameRule)
  });
}

export function buildPlaygroundFeedDataTargets(feeds: PlaygroundFeed[]) {
  const targets: PlaygroundFeedDataTarget[] = [];

  for (const feed of feeds) {
    const prochColumns = feed.prochColumns ?? [];
    // Quando o alimentador pai esta oculto, apenas os fragmentos sao renderizados;
    // o pai some do grid mas continua disponivel no configurador para reativacao.
    if (feed.hidden !== true) {
      targets.push(buildParentFeedDataTarget(feed));
    }

    for (const [fragmentIndex, fragment] of feed.fragments.entries()) {
      const { query: fragmentQuery, anchorColumns: inheritedAnchorColumns } = applyParentAnchorToFragmentQuery(
        feed,
        buildFragmentExecutableQuery(feed, fragment, fragmentIndex)
      );

      targets.push({
        id: fragment.id,
        feedId: feed.id,
        fragmentId: fragment.id,
        kind: "fragment",
        table: feed.table,
        title: fragment.valueLabel,
        position: normalizeFragmentPosition(fragment),
        columns: getFeedFragmentColumns(feed, fragment),
        columnLabels: getFeedFragmentColumnLabels(feed, fragment),
        query: fragmentQuery,
        displayColumnOverrides: getFeedFragmentDisplayColumnOverrides(feed, fragment),
        columnStyles: getEffectiveColumnStyles(feed.columnStyles, fragment.columnStyles),
        // Fatia de linhas tem a página fixa ("Linhas 36-70"); os demais fragmentos paginam como o pai.
        showPaginationInHeader: fragment.kind !== "rows" && feed.showPaginationInHeader === true,
        pageIndexed: fragment.kind === "rows" || feed.showPaginationInHeader === true,
        // Fragments inherit the parent feed's column-header visibility setting.
        hideColumnHeader: feed.hideColumnHeader === true,
        lockedFilterColumns: Array.from(
          new Set([...(fragment.sourceColumn ? [fragment.sourceColumn] : []), ...inheritedAnchorColumns])
        ),
        // Fragmentos herdam as colunas de PROCH do feed pai (mesmas chaves).
        prochColumns,
        columnFallbacks: feed.columnFallbacks ?? {},
        ...(fragment.titleAnchor && fragment.valueLabel.trim() ? { anchoredTitle: fragment.valueLabel.trim() } : {})
      });
    }
  }

  return targets;
}

export function buildPlaygroundFeedRequestKey(target: PlaygroundFeedDataTarget) {
  // Colunas sinteticas (PROCH) nao geram fetch da tabela fonte: ignora-las aqui
  // evita refetch desnecessario quando o usuario adiciona/move uma PROCH.
  const fetchedColumns = target.columns.filter((column) => !isProchColumnId(column));
  return stableStringify({
    table: target.table,
    columns: fetchedColumns,
    // Ordem e filtros do bloco são aplicados no cliente: mexer neles não refaz a busca.
    query: { ...target.query, filters: splitFeedFilters(target).base, sort: [] }
  });
}

export function buildPlaygroundFeedRequestParams(target: PlaygroundFeedDataTarget): {
  table: SheetKey;
  page: number;
  pageSize: number;
  query: string;
  matchMode: PlaygroundFeedQuery["matchMode"];
  filters: GridFilters;
  sort: SortRule[];
} {
  const query = normalizeFeedQuery(target.query);

  return {
    table: target.table,
    page: query.page,
    pageSize: query.pageSize,
    query: query.query,
    matchMode: query.matchMode,
    filters: splitFeedFilters(target).base,
    // Ordem base da tabela: é ela que define quais linhas são de cada página.
    sort: []
  };
}

export function createFeedDataRecordFromPayload(target: PlaygroundFeedDataTarget, requestKey: string, payload: GridListPayload): PlaygroundFeedDataRecord {
  return {
    targetId: target.id,
    requestKey,
    rows: payload.rows,
    totalRows: payload.totalRows,
    status: "ready",
    loadedAt: new Date().toISOString()
  };
}

export function formatPlaygroundFeedValue(value: unknown) {
  if (value == null) return "";
  if (value instanceof Date) return value.toLocaleString("pt-BR");
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function mergeFeedCellStyle(feedCell: PlaygroundCell, baseCell?: PlaygroundCell): PlaygroundCell {
  if (!baseCell?.style) return feedCell;

  return {
    ...feedCell,
    style: {
      ...feedCell.style,
      ...baseCell.style
    }
  };
}

/**
 * Aplica o estilo de coluna (area dinamica) como BASE da celula. A propria
 * celula e o estilo manual absoluto (baseCell, via mergeFeedCellStyle) vencem por
 * cima — assim uma celula pintada manualmente continua sobrescrevendo a area.
 */
function applyColumnStyle(feedCell: PlaygroundCell, columnStyle?: PlaygroundCellStyle): PlaygroundCell {
  if (!columnStyle || Object.keys(columnStyle).length === 0) return feedCell;

  return {
    ...feedCell,
    style: {
      ...columnStyle,
      ...feedCell.style
    }
  };
}

export function getPlaygroundFeedCellAt(
  target: PlaygroundFeedDataTarget,
  rows: Array<Record<string, unknown>>,
  row: number,
  col: number,
  baseCell?: PlaygroundCell,
  relationDisplayLookup: Record<string, Record<string, unknown>> = {},
  prochValueMaps: Record<string, Map<string, unknown>> = {}
): PlaygroundCell | null {
  const columnOffset = col - target.position.col;
  if (columnOffset < 0 || columnOffset >= target.columns.length) return null;

  const rowOffset = row - target.position.row;
  if (rowOffset < 0) return null;

  const column = target.columns[columnOffset];
  if (!target.hideColumnHeader && rowOffset === 0) {
    // Cabecalho (indice) do alimentador: sem cor de fundo — apenas texto azul/negrito.
    return mergeFeedCellStyle({
      value: target.columnLabels[column] ?? column,
      style: {
        color: "#1d4ed8",
        bold: true
      },
      feedId: target.id
    }, baseCell);
  }

  // When the column-header row is hidden, data starts at rowOffset 0; otherwise
  // it starts at rowOffset 1 (rowOffset 0 is the header label rendered above).
  const dataIndex = target.hideColumnHeader ? rowOffset : rowOffset - 1;
  const sourceRow = rows[dataIndex];
  if (!sourceRow) return null;

  const columnStyle = target.columnStyles?.[column];

  if (isProchColumnId(column)) {
    const proch = target.prochColumns.find((entry) => entry.id === column);
    if (!proch) {
      return mergeFeedCellStyle(applyColumnStyle({ value: "", feedId: target.id }, columnStyle), baseCell);
    }
    const map = prochValueMaps[buildProchMapKey(proch)];
    const localKey = buildProchLookupKey(sourceRow[proch.localKeyColumn]);
    const resolved = localKey && map ? map.get(localKey) : undefined;
    return mergeFeedCellStyle(
      applyColumnStyle(
        {
          value: resolved === undefined ? "" : formatPlaygroundFeedValue(resolved),
          feedId: target.id
        },
        columnStyle
      ),
      baseCell
    );
  }

  const value = resolveFeedColumnValue(sourceRow, column, relationDisplayLookup, target.columnFallbacks);

  return mergeFeedCellStyle(
    applyColumnStyle(
      {
        value: formatPlaygroundFeedValue(value),
        feedId: target.id
      },
      columnStyle
    ),
    baseCell
  );
}

export function buildPlaygroundFeedCellIndex(
  targets: PlaygroundFeedDataTarget[],
  rowsByTargetId: Record<string, Array<Record<string, unknown>>>,
  baseCells: Record<string, PlaygroundCell> = {},
  relationDisplayLookupByTargetId: Record<string, Record<string, Record<string, unknown>>> = {},
  prochValueMaps: Record<string, Map<string, unknown>> = {}
) {
  const cells: Record<string, PlaygroundCell> = {};

  for (const target of targets) {
    const rows = rowsByTargetId[target.id] ?? [];
    const rowCount = target.hideColumnHeader ? rows.length : rows.length + 1;
    const relationDisplayLookup = relationDisplayLookupByTargetId[target.id] ?? {};

    for (let rowOffset = 0; rowOffset < rowCount; rowOffset += 1) {
      for (let columnOffset = 0; columnOffset < target.columns.length; columnOffset += 1) {
        const row = target.position.row + rowOffset;
        const col = target.position.col + columnOffset;
        const key = `${row}:${col}`;
        const cell = getPlaygroundFeedCellAt(target, rows, row, col, baseCells[key], relationDisplayLookup, prochValueMaps);
        if (cell) {
          cells[key] = cell;
        }
      }
    }
  }

  // Titulos ancorados por ultimo: celula ja ocupada por outra area continua dela
  // (a sobreposicao aparece em detectPlaygroundProblems).
  for (const target of targets) {
    const titleCell = getAnchoredTitleCell(target);
    if (!titleCell || !target.anchoredTitle) continue;
    const key = `${titleCell.row}:${titleCell.col}`;
    if (cells[key]) continue;
    cells[key] = mergeFeedCellStyle(
      { value: target.anchoredTitle, style: { bold: true, color: "#0f172a" }, feedId: target.id },
      baseCells[key]
    );
  }

  return cells;
}

export function getFeedFragmentExclusionLiterals(feed: PlaygroundFeed, sourceColumn: string) {
  return getFragmentValueLiterals(feed.fragments, sourceColumn);
}
