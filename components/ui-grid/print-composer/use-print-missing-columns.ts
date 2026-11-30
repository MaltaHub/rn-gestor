"use client";

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  findMissingPrintColumns,
  insertInTemplateOrder,
  insertSortRule,
  type MissingPrintColumn
} from "@/components/ui-grid/print-composer/missing-columns";
import type { PrintTemplate } from "@/components/ui-grid/print-composer/types";
import type { PrintSortRule } from "@/components/ui-grid/print-job";
import type { SheetKey } from "@/components/ui-grid/types";

type Params = {
  sheetKey: SheetKey;
  template: PrintTemplate | null;
  /** Muda a cada aplicacao de template (mesmo que seja o mesmo id) — zera o aviso. */
  applyToken: number;
  allColumns: string[];
  addForeignColumn: (key: string) => void;
  setPrintColumns: Dispatch<SetStateAction<string[]>>;
  setPrintFilters: Dispatch<SetStateAction<Record<string, string[]>>>;
  setPrintDisplayColumnOverrides: Dispatch<SetStateAction<Record<string, string>>>;
  setPrintSortRules: Dispatch<SetStateAction<PrintSortRule[]>>;
  setPrintSectionColumn: Dispatch<SetStateAction<string>>;
  setPrintSectionValues: Dispatch<SetStateAction<string[]>>;
};

export type PrintMissingColumnsApi = {
  missing: MissingPrintColumn[];
  restoring: ReadonlySet<string>;
  restore: (key: string) => void;
  dismiss: (key: string) => void;
};

/**
 * Colunas do template que o grid nao tem agora. "Restaurar" devolve a coluna
 * estrangeira ao grid; quando ela chega em `allColumns`, volta ao template no
 * lugar de antes, com filtro, expansao, ordenacao e secao que o template tinha.
 */
export function usePrintMissingColumns(params: Params): PrintMissingColumnsApi {
  const { sheetKey, template, applyToken, allColumns, addForeignColumn } = params;
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [restoring, setRestoring] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    setDismissed(new Set());
    setRestoring(new Set());
  }, [applyToken]);

  const missing = useMemo(() => {
    if (!template || allColumns.length === 0) return [];
    const labels = template.config.columnLabels ?? {};
    return findMissingPrintColumns(sheetKey, template.config, allColumns, (column) => labels[column]).filter(
      (column) => !dismissed.has(column.key)
    );
  }, [allColumns, dismissed, sheetKey, template]);

  const {
    setPrintColumns,
    setPrintFilters,
    setPrintDisplayColumnOverrides,
    setPrintSortRules,
    setPrintSectionColumn,
    setPrintSectionValues
  } = params;

  useEffect(() => {
    if (!template || restoring.size === 0) return;
    const available = new Set(allColumns);
    const arrived = [...restoring].filter((key) => available.has(key));
    if (arrived.length === 0) return;
    const cfg = template.config;
    for (const key of arrived) {
      setPrintColumns((prev) => insertInTemplateOrder(cfg.columns ?? [], prev, key));
      const filter = cfg.filters?.[key];
      if (Array.isArray(filter)) setPrintFilters((prev) => (key in prev ? prev : { ...prev, [key]: filter }));
      const override = cfg.displayColumnOverrides?.[key];
      if (override) setPrintDisplayColumnOverrides((prev) => (key in prev ? prev : { ...prev, [key]: override }));
      setPrintSortRules((prev) => insertSortRule(cfg.sortRules ?? [], prev, key));
      if (cfg.sectionColumn === key) {
        setPrintSectionColumn((prev) => prev || key);
        setPrintSectionValues((prev) => (prev.length > 0 ? prev : cfg.sectionValues ?? []));
      }
    }
    setRestoring((prev) => new Set([...prev].filter((key) => !arrived.includes(key))));
  }, [
    allColumns,
    restoring,
    setPrintColumns,
    setPrintDisplayColumnOverrides,
    setPrintFilters,
    setPrintSectionColumn,
    setPrintSectionValues,
    setPrintSortRules,
    template
  ]);

  const restore = useCallback(
    (key: string) => {
      setRestoring((prev) => new Set(prev).add(key));
      addForeignColumn(key);
    },
    [addForeignColumn]
  );

  const dismiss = useCallback((key: string) => {
    setDismissed((prev) => new Set(prev).add(key));
  }, []);

  return { missing, restoring, restore, dismiss };
}
