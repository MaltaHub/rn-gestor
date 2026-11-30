import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActorContext } from "@/lib/api/auth";
import { listGridRows } from "@/lib/api/grid/service";
import { buildRelationDisplayLookup, collectRequiredRelationTables, resolveDisplayValueFromLookup } from "@/components/ui-grid/core/grid-rules";
import { materializeForeignColumns, validForeignColumns } from "@/components/ui-grid/core/foreign-columns";
import { applyAnchorFilter } from "@/components/ui-grid/print-composer/anchor-filter-apply";
import type { PrintAnchorFilter, PrintTemplateConfig } from "@/components/ui-grid/print-composer/types";
import { buildPrintableHtml, filterRowsByPrintFilters } from "@/components/ui-grid/print-job";
import type { SheetKey } from "@/components/ui-grid/types";
import { normalizarTexto } from "@/lib/domain/whatsapp/interpretar";
import type { Database } from "@/lib/supabase/database.types";
import { renderizarPdf } from "@/lib/domain/print-server/pdf";

/**
 * PDF do estoque pelo WhatsApp = a MESMA impressão do botão do grid de carros (home),
 * com um template salvo em print_templates. Mesmos dados (serviço do grid), mesmo
 * pré-filtro (âncora), filtros, rótulos de FK, colunas estrangeiras e o mesmo HTML.
 * Escopo do template é sempre "tabela inteira" (não há seleção no WhatsApp).
 */
type DomainSupabase = SupabaseClient<Database>;
type Linha = Record<string, unknown>;

const SHEET: SheetKey = "carros";
const PAGE_SIZE = 200;
const MAX_PAGINAS = 50;

export type TemplateImpressao = { id: string; title: string; config: PrintTemplateConfig; anchor_filter: PrintAnchorFilter | null };

/** Sem termo: o template chamado "estoque" (ou o único). Com termo: o único cujo nome casa. */
export function escolherTemplate(templates: TemplateImpressao[], termo: string | null): TemplateImpressao | null {
  if (templates.length === 0) return null;
  const nome = (template: TemplateImpressao) => normalizarTexto(template.title);
  if (!termo) {
    return templates.find((template) => nome(template) === "estoque") ?? (templates.length === 1 ? templates[0] : null);
  }
  const alvo = normalizarTexto(termo);
  const exato = templates.find((template) => nome(template) === alvo);
  if (exato) return exato;
  const parecidos = templates.filter((template) => nome(template).includes(alvo) || alvo.includes(nome(template)));
  return parecidos.length === 1 ? parecidos[0] : null;
}

async function listarTemplates(supabase: DomainSupabase): Promise<TemplateImpressao[]> {
  const { data, error } = await supabase
    .from("print_templates")
    .select("id, title, config, anchor_filter, updated_at")
    .eq("sheet_key", SHEET)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`ESTOQUE_TEMPLATES_FAILED ${error.code ?? ""}`);
  // Mesmo nome em dois usuários: vale o mais recente.
  const vistos = new Set<string>();
  return (data ?? [])
    .filter((row) => {
      const chave = normalizarTexto(row.title);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .map((row) => ({
      id: row.id,
      title: row.title,
      config: row.config as unknown as PrintTemplateConfig,
      anchor_filter: (row.anchor_filter as unknown as PrintAnchorFilter | null) ?? null
    }));
}

/** Todas as linhas de uma tabela pelo serviço do grid (mesma forma que o navegador recebe). */
async function listarTodasAsLinhas(supabase: DomainSupabase, actor: ActorContext, table: SheetKey) {
  const rows: Linha[] = [];
  let header: string[] = [];
  for (let page = 1; page <= MAX_PAGINAS; page += 1) {
    const req = new NextRequest(`http://interno/api/v1/grid/${table}?page=${page}&pageSize=${PAGE_SIZE}`);
    const data = await listGridRows({ req, table, actor, supabase });
    if (page === 1) header = data.header;
    rows.push(...(data.rows as Linha[]));
    if (rows.length >= data.totalRows || data.rows.length < PAGE_SIZE) break;
  }
  return { rows, header };
}

export async function gerarEstoquePdf(input: {
  supabase: DomainSupabase;
  actor: ActorContext;
  termo: string | null;
}): Promise<{ pdf: { bytes: Uint8Array; nomeArquivo: string; titulo: string; linhas: number } } | { opcoes: string[] }> {
  const templates = await listarTemplates(input.supabase);
  const template = escolherTemplate(templates, input.termo);
  if (!template) return { opcoes: templates.map((item) => item.title) };

  const html = await montarHtmlDoTemplate(input.supabase, input.actor, template);
  const bytes = await renderizarPdf(html.html);
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" })
    .format(new Date())
    .replace(/\//g, "-");
  const slug = normalizarTexto(template.title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "estoque";
  return { pdf: { bytes, nomeArquivo: `${slug}-${data}.pdf`, titulo: html.titulo, linhas: html.linhas } };
}

export async function montarHtmlDoTemplate(supabase: DomainSupabase, actor: ActorContext, template: TemplateImpressao) {
  const cfg = template.config;
  const { rows: baseRows, header } = await listarTodasAsLinhas(supabase, actor, SHEET);

  const foreign = validForeignColumns(
    SHEET,
    [...(cfg.columns ?? []), ...(cfg.sortRules ?? []).map((rule) => rule.column), cfg.sortColumn, cfg.sectionColumn, ...Object.keys(cfg.filters ?? {})].filter(
      (column): column is string => Boolean(column)
    ),
    header
  );
  const validColumns = new Set([...header, ...foreign.map((column) => column.key)]);
  const overrides = Object.fromEntries(Object.entries(cfg.displayColumnOverrides ?? {}).filter(([column]) => validColumns.has(column)));

  const tabelas = new Set<SheetKey>([
    ...collectRequiredRelationTables({ sheetKey: SHEET, displayColumnOverrides: [overrides] }),
    ...foreign.flatMap((column) => column.tables)
  ]);
  const cache: Partial<Record<SheetKey, { rows: Linha[] }>> = {};
  for (const tabela of tabelas) {
    try {
      cache[tabela] = await listarTodasAsLinhas(supabase, actor, tabela);
    } catch (error) {
      // Tabela que o cargo não lê: a coluna sai com o valor cru, como no grid.
      console.warn("[ESTOQUE_RELACAO_IGNORADA]", { tabela, erro: error instanceof Error ? error.message : String(error) });
    }
  }
  const getRows = (table: SheetKey) => cache[table]?.rows ?? null;

  const rows = materializeForeignColumns(baseRows, foreign, getRows);
  const lookup = buildRelationDisplayLookup(SHEET, overrides, cache as Parameters<typeof buildRelationDisplayLookup>[2]);
  const resolveValue = (row: Linha, column: string) => resolveDisplayValueFromLookup(row, column, lookup);

  const columns = (cfg.columns ?? []).filter((column) => validColumns.has(column));
  if (columns.length === 0) throw new Error("ESTOQUE_TEMPLATE_SEM_COLUNAS");
  const label = (column: string) => cfg.columnLabels?.[column]?.trim() || column;

  const filters = Object.fromEntries(
    Object.entries(cfg.filters ?? {}).filter(([column, values]) => validColumns.has(column) && Array.isArray(values))
  ) as Record<string, string[]>;
  const linhas = filterRowsByPrintFilters(applyAnchorFilter(rows, template.anchor_filter), filters);

  const sortRules = (cfg.sortRules ?? []).filter((rule) => rule && validColumns.has(rule.column));
  const regras =
    sortRules.length > 0
      ? sortRules.map((rule) => ({ column: rule.column, direction: rule.direction === "desc" ? ("desc" as const) : ("asc" as const), label: label(rule.column) }))
      : cfg.sortColumn && validColumns.has(cfg.sortColumn)
        ? [{ column: cfg.sortColumn, direction: cfg.sortDirection === "desc" ? ("desc" as const) : ("asc" as const), label: label(cfg.sortColumn) }]
        : [];
  const sectionColumn = cfg.sectionColumn && validColumns.has(cfg.sectionColumn) ? cfg.sectionColumn : "";

  const titulo = cfg.title?.trim() || template.title;
  const includeOthers = cfg.includeOthers ?? true;
  // Linhas que de fato saem no papel: com seções e sem "Outros", só as dos valores escolhidos.
  const impressas =
    sectionColumn && !includeOthers
      ? linhas.filter((row) => {
          const raw = row[sectionColumn];
          return (cfg.sectionValues ?? []).includes(raw == null || raw === "" ? "__empty__" : String(raw));
        }).length
      : linhas.length;
  const html = buildPrintableHtml(
    {
      title: titulo,
      rows: linhas,
      columns: columns.map((column) => ({ key: column, label: label(column) })),
      sortRules: regras,
      sectionColumn,
      sectionValues: sectionColumn ? cfg.sectionValues ?? [] : [],
      includeOthers,
      itemLabelPlural: "veiculos",
      highlightRules: Array.isArray(cfg.highlightRules) ? cfg.highlightRules : [],
      highlightOpacityPercent: cfg.highlightOpacityPercent,
      resolveValue
    },
    { timeZone: "America/Sao_Paulo" }
  );
  return { html, titulo, linhas: impressas };
}
