import type { PlaygroundFeedDataTarget } from "@/components/playground/domain/feed-data";
import { normalizeFeedQuery } from "@/components/playground/domain/feed-query";
import type { GridFilters } from "@/components/ui-grid/types";

/**
 * Bloco PAGINADO (paginação no cabeçalho ou fatia de linhas): a página é o índice
 * principal (pedido do Kaic, 2026-12-02). Os filtros da BASE (âncora e coluna do
 * fragmento) vão para o servidor e definem as páginas; os demais filtram só as linhas
 * da página. Bloco sem paginação filtra tudo no servidor, como sempre.
 */
type Linha = Record<string, unknown>;
type Alvo = Pick<PlaygroundFeedDataTarget, "query" | "pageIndexed" | "lockedFilterColumns">;

export function splitFeedFilters(target: Alvo): { base: GridFilters; local: GridFilters } {
  const { filters } = normalizeFeedQuery(target.query);
  if (!target.pageIndexed) return { base: filters, local: {} };
  const base: GridFilters = {};
  const local: GridFilters = {};
  for (const [column, expression] of Object.entries(filters)) {
    (target.lockedFilterColumns.includes(column) ? base : local)[column] = expression;
  }
  return { base, local };
}

const vazio = (value: unknown) => value == null || (typeof value === "string" && value.trim() === "");
const VAZIO = "VAZIO";

function igual(value: unknown, literal: string): boolean {
  if (literal.toUpperCase() === VAZIO) return vazio(value);
  if (vazio(value)) return false;
  if (typeof value === "number") return value === Number(literal);
  return String(value).trim().toLowerCase() === literal.toLowerCase();
}

function comparar(value: unknown, literal: string): number | null {
  if (vazio(value)) return null;
  const a = Number(value);
  const b = Number(literal);
  if (Number.isFinite(a) && Number.isFinite(b)) return a - b;
  return String(value) < literal ? -1 : String(value) > literal ? 1 : 0;
}

const lista = (texto: string) => texto.split("|").map((item) => item.trim()).filter(Boolean);

/** Mesma linguagem de filtro do servidor (applyGridFilters), sobre a linha já carregada. */
export function matchesFeedFilter(value: unknown, expressionRaw: string): boolean {
  const expression = expressionRaw.trim();
  if (!expression) return true;
  const upper = expression.toUpperCase();
  if (upper === VAZIO) return vazio(value);
  if (upper === "!VAZIO") return !vazio(value);
  if (upper.startsWith("EXCETO ")) return !lista(expression.slice(7)).some((item) => igual(value, item));
  for (const op of [">=", "<=", "!=", ">", "<", "="] as const) {
    if (!expression.startsWith(op)) continue;
    const literal = expression.slice(op.length).trim();
    if (op === "=") return igual(value, literal);
    if (op === "!=") return !igual(value, literal);
    const ordem = comparar(value, literal);
    if (ordem === null) return false;
    return op === ">=" ? ordem >= 0 : op === "<=" ? ordem <= 0 : op === ">" ? ordem > 0 : ordem < 0;
  }
  if (expression.includes("|")) return lista(expression).some((item) => igual(value, item));
  return !vazio(value) && String(value).toLowerCase().includes(expression.toLowerCase());
}

export function filterFeedBlockRows(rows: Linha[], target: Alvo): Linha[] {
  const entries = Object.entries(splitFeedFilters(target).local);
  return entries.length === 0 ? rows : rows.filter((row) => entries.every(([column, expression]) => matchesFeedFilter(row[column], expression)));
}
