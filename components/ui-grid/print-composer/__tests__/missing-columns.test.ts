import { describe, expect, it } from "vitest";
import {
  findMissingPrintColumns,
  insertInTemplateOrder,
  insertSortRule,
  templateColumnRefs
} from "@/components/ui-grid/print-composer/missing-columns";
import type { PrintTemplateConfig } from "@/components/ui-grid/print-composer/types";

function config(partial: Partial<PrintTemplateConfig>): PrintTemplateConfig {
  return {
    title: "",
    scope: "table",
    columns: [],
    columnLabels: {},
    filters: {},
    displayColumnOverrides: {},
    sortColumn: "",
    sortDirection: "asc",
    sortRules: [],
    sectionColumn: "",
    sectionValues: [],
    includeOthers: true,
    highlightOpacityPercent: 30,
    highlightRules: [],
    ...partial
  };
}

describe("templateColumnRefs", () => {
  it("junta colunas, filtros, ordenacao, secao e destaques sem repetir", () => {
    const refs = templateColumnRefs(
      config({
        columns: ["placa", "carro_id>chassi"],
        filters: { local: ["LOJA"] },
        sortRules: [{ column: "placa", direction: "asc" }],
        sectionColumn: "estado_venda",
        highlightRules: [{ id: "1", column: "cor", operator: "eq", valuesInput: "", label: "", color: "#000" }]
      })
    );
    expect(refs).toEqual(["placa", "carro_id>chassi", "local", "estado_venda", "cor"]);
  });
});

describe("findMissingPrintColumns", () => {
  it("estrangeira valida e restauravel; coluna que saiu do schema nao", () => {
    const missing = findMissingPrintColumns(
      "documentos",
      config({ columns: ["carro_id", "carro_id>modelo_id>modelo", "coluna_antiga"], columnLabels: { "carro_id>modelo_id>modelo": "Modelo" } }),
      ["carro_id", "envelope"],
      (column) => ({ "carro_id>modelo_id>modelo": "Modelo" })[column]
    );
    expect(missing).toEqual([
      expect.objectContaining({ key: "carro_id>modelo_id>modelo", label: "Modelo", restorable: true }),
      expect.objectContaining({ key: "coluna_antiga", label: "coluna_antiga", restorable: false })
    ]);
  });

  it("nada falta quando o grid tem tudo", () => {
    expect(findMissingPrintColumns("documentos", config({ columns: ["carro_id"] }), ["carro_id"], () => undefined)).toEqual([]);
  });
});

describe("insertInTemplateOrder", () => {
  it("volta para o lugar que tinha no template", () => {
    expect(insertInTemplateOrder(["a", "b", "c", "d"], ["a", "c", "d"], "b")).toEqual(["a", "b", "c", "d"]);
  });

  it("vai para o inicio quando nada antes dela esta selecionado", () => {
    expect(insertInTemplateOrder(["a", "b", "c"], ["c"], "a")).toEqual(["a", "c"]);
  });

  it("respeita a ordem que o usuario mudou depois", () => {
    expect(insertInTemplateOrder(["a", "b", "c"], ["c", "a"], "b")).toEqual(["c", "a", "b"]);
  });

  it("nao duplica e ignora coluna fora do template", () => {
    expect(insertInTemplateOrder(["a", "b"], ["a", "b"], "b")).toEqual(["a", "b"]);
    expect(insertInTemplateOrder(["a"], ["a"], "z")).toEqual(["a"]);
  });
});

describe("insertSortRule", () => {
  it("devolve a regra da coluna na posicao relativa do template", () => {
    expect(
      insertSortRule(
        [
          { column: "x", direction: "desc" },
          { column: "y", direction: "asc" }
        ],
        [{ column: "y", direction: "asc" }],
        "x"
      )
    ).toEqual([
      { column: "x", direction: "desc" },
      { column: "y", direction: "asc" }
    ]);
  });

  it("sem regra no template nao muda nada", () => {
    const current = [{ column: "y", direction: "asc" as const }];
    expect(insertSortRule([], current, "x")).toBe(current);
  });
});
