"use client";

import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import { parseEnvelope } from "@/lib/api/http-client";
import type { FichaGerente, ListaMovimentos, PeriodoResumo, ResumoGerente, TipoMovimento } from "@/lib/domain/gerente/types";

/**
 * Cliente das rotas /api/v1/gerente/** (aba Gerente). A última resposta fica em memória:
 * voltar para uma seção mostra na hora o que já veio e atualiza por trás.
 */
const cache = new Map<string, unknown>();

export function emCache<T>(chave: string): T | null {
  return (cache.get(chave) as T | undefined) ?? null;
}

function guardar<T>(chave: string, data: T): T {
  cache.set(chave, data);
  return data;
}

export const chaveResumo = (periodo: PeriodoResumo) => `resumo|${periodo}`;
export const chaveMovimentos = (tipo: TipoMovimento) => `mov|${tipo}`;
export const chaveFicha = (carroId: string) => `ficha|${carroId}`;

export async function fetchResumoGerente(auth: RequestAuth, periodo: PeriodoResumo, signal?: AbortSignal): Promise<ResumoGerente> {
  const res = await fetchAuthed(`/api/v1/gerente/resumo?periodo=${periodo}`, auth, { cache: "no-store", signal });
  return guardar(chaveResumo(periodo), await parseEnvelope<ResumoGerente>(res, { fallbackErrorMessage: "Falha ao carregar as métricas." }));
}

export async function fetchMovimentacoes(
  auth: RequestAuth,
  params: { tipo: TipoMovimento; cursor?: string | null; signal?: AbortSignal }
): Promise<ListaMovimentos> {
  const query = new URLSearchParams({ tipo: params.tipo });
  if (params.cursor) query.set("cursor", params.cursor);
  const res = await fetchAuthed(`/api/v1/gerente/movimentacoes?${query.toString()}`, auth, { cache: "no-store", signal: params.signal });
  const data = await parseEnvelope<ListaMovimentos>(res, { fallbackErrorMessage: "Falha ao carregar as movimentações." });
  return params.cursor ? data : guardar(chaveMovimentos(params.tipo), data);
}

export async function fetchFichaGerente(auth: RequestAuth, carroId: string, signal?: AbortSignal): Promise<FichaGerente> {
  const res = await fetchAuthed(`/api/v1/gerente/veiculos/${encodeURIComponent(carroId)}`, auth, { cache: "no-store", signal });
  return guardar(chaveFicha(carroId), await parseEnvelope<FichaGerente>(res, { fallbackErrorMessage: "Falha ao carregar o veículo." }));
}
