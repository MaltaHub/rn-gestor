"use client";

import { fetchAuthed } from "@/components/ui-grid/api";
import { openPendingPrintWindow } from "@/components/ui-grid/print-job";
import type { RequestAuth } from "@/components/ui-grid/types";
import { parseEnvelope } from "@/lib/api/http-client";
import { buildCompactPrintHtml, type RelatorioCompacto } from "@/lib/domain/relatorios/compacto";

export type RelatorioPronto = "repetidos" | "documentos";

/** Relatórios prontos do botão Imprimir (grid) e da aba Gerente. */
export const RELATORIOS_PRONTOS: Array<{ id: RelatorioPronto; label: string; descricao: string }> = [
  { id: "repetidos", label: "Repetidos", descricao: "Disponíveis agrupados pelo modelo (grupos com 2+ carros)" },
  { id: "documentos", label: "Documentos", descricao: "Envelopes na loja: placa, responsável e renavam" }
];

export async function fetchRelatorio(auth: RequestAuth, id: RelatorioPronto, signal?: AbortSignal): Promise<RelatorioCompacto> {
  const res = await fetchAuthed(`/api/v1/relatorios/${id}`, auth, { cache: "no-store", signal });
  return parseEnvelope<RelatorioCompacto>(res, { fallbackErrorMessage: "Falha ao montar o relatório." });
}

/** Abre a janela no clique e imprime o relatório com os dados do momento. */
export async function imprimirRelatorio(auth: RequestAuth, id: RelatorioPronto): Promise<void> {
  const janela = openPendingPrintWindow("Montando o relatório com os dados de agora…");
  try {
    janela.write(buildCompactPrintHtml(await fetchRelatorio(auth, id)));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao montar o relatório.";
    janela.fail(message);
    throw error;
  }
}
