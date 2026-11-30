import { describe, expect, it } from "vitest";
import {
  decideCloudMerge,
  pageHasContent,
  sendPageToCloud,
  withLocalOnlyPages,
  workbookForCloud
} from "@/components/playground/domain/cloud-sync";
import { createPlaygroundPage, createWorkbook } from "@/components/playground/grid-utils";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";
import type { PlaygroundPage, PlaygroundWorkbook } from "@/components/playground/types";

function page(id: string, value?: string): PlaygroundPage {
  const base = createPlaygroundPage(1);
  return { ...base, id, name: id, cells: value ? { "0:0": { value } } : {} };
}

function workbook(...pages: PlaygroundPage[]): PlaygroundWorkbook {
  return { ...createWorkbook(), pages, activePageId: pages[0].id };
}

describe("decideCloudMerge", () => {
  it("primeira vez: paginas com conteudo ficam 'so neste navegador'; vazias nao", () => {
    const decision = decideCloudMerge({ local: workbook(page("a", "x"), page("b")), cloud: null, localPending: false, localRevision: 0 });
    expect(decision.kind).toBe("first-sync");
    if (decision.kind !== "first-sync") return;
    expect(decision.workbook.pages.map((p) => p.localOnly ?? false)).toEqual([true, false]);
  });

  it("sem edicao pendente: vale a nuvem + paginas que so existem aqui", () => {
    const decision = decideCloudMerge({
      local: workbook(page("a", "local"), page("z", "so aqui")),
      cloud: { workbook: workbook(page("a", "nuvem")), revisao: 4 },
      localPending: false,
      localRevision: 3
    });
    expect(decision.kind).toBe("use-cloud");
    if (decision.kind !== "use-cloud") return;
    expect(decision.workbook.pages.map((p) => [p.id, p.cells["0:0"]?.value, p.localOnly ?? false])).toEqual([
      ["a", "nuvem", false],
      ["z", "so aqui", true]
    ]);
  });

  it("edicao pendente sobre a mesma revisao: vale a deste navegador", () => {
    expect(
      decideCloudMerge({ local: workbook(page("a", "x")), cloud: { workbook: workbook(page("a")), revisao: 2 }, localPending: true, localRevision: 2 }).kind
    ).toBe("use-local");
  });

  it("edicao pendente sobre revisao antiga: conflito (o usuario escolhe)", () => {
    expect(
      decideCloudMerge({ local: workbook(page("a", "x")), cloud: { workbook: workbook(page("a")), revisao: 5 }, localPending: true, localRevision: 2 }).kind
    ).toBe("conflict");
  });
});

describe("envio para a nuvem", () => {
  it("a nuvem nao recebe paginas 'so neste navegador'", () => {
    const wb = workbook({ ...page("a", "x"), localOnly: true }, page("b", "y"));
    const cloud = workbookForCloud(wb);
    expect(cloud.pages.map((p) => p.id)).toEqual(["b"]);
    expect(cloud.activePageId).toBe("b");
  });

  it("enviar tira a marca", () => {
    expect(sendPageToCloud({ ...page("a", "x"), localOnly: true }).localOnly).toBeUndefined();
  });

  it("pagina vazia que so existe aqui nao volta como 'so neste navegador'", () => {
    const merged = withLocalOnlyPages(workbook(page("a", "x")), workbook(page("a", "x"), page("vazia")));
    expect(merged.pages.map((p) => p.id)).toEqual(["a"]);
  });

  it("a marca sobrevive a migracao do workbook", () => {
    const migrated = migratePlaygroundWorkbook(workbook({ ...page("a", "x"), localOnly: true }));
    expect(migrated.pages[0].localOnly).toBe(true);
    expect(pageHasContent(migrated.pages[0])).toBe(true);
  });
});
