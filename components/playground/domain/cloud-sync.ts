import type { PlaygroundPage, PlaygroundWorkbook } from "@/components/playground/types";

/**
 * Regras puras da sincronizacao do Playground com a nuvem.
 *
 * - A nuvem guarda a pasta SEM as paginas `localOnly`.
 * - `localOnly` marca pagina que existe so neste navegador (dados antigos de
 *   antes da nuvem, ou pagina que sumiu da nuvem por outro computador). O
 *   usuario envia quando quiser; nada some sem ele decidir.
 */

export type CloudWorkbookRecord = { workbook: PlaygroundWorkbook; revisao: number };

export type CloudMergeDecision =
  | { kind: "first-sync"; workbook: PlaygroundWorkbook }
  | { kind: "use-local" }
  | { kind: "use-cloud"; workbook: PlaygroundWorkbook }
  | { kind: "conflict" };

export function pageHasContent(page: PlaygroundPage) {
  return page.feeds.length > 0 || Object.values(page.cells).some((cell) => cell.value.trim().length > 0 || Boolean(cell.style));
}

/** A pasta como ela vai para a nuvem: sem as paginas que so existem aqui. */
export function workbookForCloud(workbook: PlaygroundWorkbook): PlaygroundWorkbook {
  const pages = workbook.pages.filter((page) => page.localOnly !== true);
  const activePageId = pages.some((page) => page.id === workbook.activePageId) ? workbook.activePageId : pages[0]?.id ?? workbook.activePageId;
  return { ...workbook, pages, activePageId };
}

/** Paginas da nuvem + as deste navegador que a nuvem nao tem (marcadas localOnly). */
export function withLocalOnlyPages(cloud: PlaygroundWorkbook, local: PlaygroundWorkbook): PlaygroundWorkbook {
  const cloudIds = new Set(cloud.pages.map((page) => page.id));
  const extras = local.pages
    .filter((page) => !cloudIds.has(page.id) && pageHasContent(page))
    .map((page) => ({ ...page, localOnly: true }));
  return extras.length === 0 ? cloud : { ...cloud, pages: [...cloud.pages, ...extras] };
}

/**
 * O que fazer ao carregar a nuvem.
 * `localPending` = ha edicao deste navegador ainda nao enviada;
 * `localRevision` = a revisao da nuvem em que essa edicao se baseou.
 */
export function decideCloudMerge(params: {
  local: PlaygroundWorkbook;
  cloud: CloudWorkbookRecord | null;
  localPending: boolean;
  localRevision: number;
}): CloudMergeDecision {
  const { local, cloud, localPending, localRevision } = params;

  if (!cloud) {
    // Primeira vez: o que ja existe aqui fica marcado "so neste navegador".
    const pages = local.pages.map((page) => (pageHasContent(page) ? { ...page, localOnly: true } : page));
    return { kind: "first-sync", workbook: { ...local, pages } };
  }

  if (localPending) {
    return localRevision === cloud.revisao ? { kind: "use-local" } : { kind: "conflict" };
  }

  return { kind: "use-cloud", workbook: withLocalOnlyPages(cloud.workbook, local) };
}

/** Tira a marca "so neste navegador" (o proximo salvamento leva a pagina para a nuvem). */
export function sendPageToCloud(page: PlaygroundPage): PlaygroundPage {
  if (page.localOnly !== true) return page;
  const next = { ...page, updatedAt: new Date().toISOString() };
  delete next.localOnly;
  return next;
}
