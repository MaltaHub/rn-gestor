"use client";

import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import { parseEnvelope } from "@/lib/api/http-client";
import type { FichaGerente, ListaMovimentos, PeriodoResumo, ResumoGerente, TipoMovimento } from "@/lib/domain/gerente/types";

/** Cliente das rotas /api/v1/gerente/** (aba Gerente). */

export async function fetchResumoGerente(auth: RequestAuth, periodo: PeriodoResumo, signal?: AbortSignal): Promise<ResumoGerente> {
  const res = await fetchAuthed(`/api/v1/gerente/resumo?periodo=${periodo}`, auth, { cache: "no-store", signal });
  return parseEnvelope<ResumoGerente>(res, { fallbackErrorMessage: "Falha ao carregar as métricas." });
}

export async function fetchMovimentacoes(
  auth: RequestAuth,
  params: { tipo: TipoMovimento; cursor?: string | null; signal?: AbortSignal }
): Promise<ListaMovimentos> {
  const query = new URLSearchParams({ tipo: params.tipo });
  if (params.cursor) query.set("cursor", params.cursor);
  const res = await fetchAuthed(`/api/v1/gerente/movimentacoes?${query.toString()}`, auth, { cache: "no-store", signal: params.signal });
  return parseEnvelope<ListaMovimentos>(res, { fallbackErrorMessage: "Falha ao carregar as movimentações." });
}

export async function fetchFichaGerente(auth: RequestAuth, carroId: string, signal?: AbortSignal): Promise<FichaGerente> {
  const res = await fetchAuthed(`/api/v1/gerente/veiculos/${encodeURIComponent(carroId)}`, auth, { cache: "no-store", signal });
  return parseEnvelope<FichaGerente>(res, { fallbackErrorMessage: "Falha ao carregar o veículo." });
}
