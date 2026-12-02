"use client";

import { parseEnvelope } from "@/lib/api/http-client";
import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import type { AcaoAssistente, DesfazerPendencia, EstadoAssistente, Pedido, RespostaAssistente, ResultadoAssistente } from "@/lib/domain/assistente/tipos";

const ROTA = "/api/v1/vendedor/assistente";

export async function fetchEstadoAssistente(auth: RequestAuth): Promise<EstadoAssistente> {
  return parseEnvelope<EstadoAssistente>(await fetchAuthed(ROTA, auth, { cache: "no-store" }));
}

/** Pergunta ao assistente. Nunca grava: a resposta é uma proposta, uma escolha ou um texto. */
export async function perguntarAssistente(auth: RequestAuth, entrada: { texto: string } | { pedido: Pedido }): Promise<RespostaAssistente> {
  return parseEnvelope<RespostaAssistente>(await fetchAuthed(ROTA, auth, { method: "POST", body: JSON.stringify(entrada) }));
}

export async function desfazerAssistente(auth: RequestAuth, pendencia: DesfazerPendencia): Promise<{ texto: string }> {
  return parseEnvelope<{ texto: string }>(await fetchAuthed(`${ROTA}/desfazer`, auth, { method: "POST", body: JSON.stringify({ pendencia }) }));
}

export async function confirmarAssistente(auth: RequestAuth, acoes: AcaoAssistente[]): Promise<ResultadoAssistente> {
  const corpo = acoes.length === 1 ? { acao: acoes[0] } : { acoes };
  return parseEnvelope<ResultadoAssistente>(await fetchAuthed(`${ROTA}/confirmar`, auth, { method: "POST", body: JSON.stringify(corpo) }));
}
