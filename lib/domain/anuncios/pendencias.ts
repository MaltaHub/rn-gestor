import type { SupabaseClient } from "@supabase/supabase-js";
import { describeAudit } from "@/lib/api/audit-context";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { hasRequiredRole } from "@/lib/domain/access";
import { ANUNCIO_INSIGHT_CODE, isAnuncioInsightCode, type AnuncioInsightCode } from "@/lib/domain/anuncios-insights";
import { updateAnuncio } from "@/lib/domain/anuncios/service";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

export const CONTEXTO_PRECO_CONFIRMADO = "Pendência confirmada: anúncio atualizado para o preço de tabela";

export type ConfirmarPendenciaAnuncioInput = {
  supabase: DomainSupabase;
  actor: ActorContext;
  anuncioId: string;
  code: unknown;
  /**
   * Preço que a pessoa viu ao confirmar. Se a tabela mudou no meio, a confirmação é
   * recusada: ela valeria para um preço que ninguém publicou.
   */
  precoEsperado?: number | null;
  /** De onde veio a confirmação (aparece na auditoria). */
  origem?: string;
};

export type PendenciaAnuncioConfirmada = {
  verified: true;
  id: string;
  code: AnuncioInsightCode;
  /** Preenchidos só quando a confirmação mudou o preço gravado. */
  valorAnterior: number | null;
  valorNovo: number | null;
};

/**
 * Confirmar a pendência = "já fiz no anúncio de verdade". Para ATUALIZAR_ANUNCIO, o preço
 * gravado em `anuncios` passa a ser o de tabela do veículo (`carros.preco_original`), lido
 * AQUI: o cliente nunca manda o valor. As demais só registram a verificação. Quem não edita
 * anúncio (abaixo de SECRETARIO) só muda o preço com a pendência aberta de verdade.
 */
export async function confirmarPendenciaAnuncio(input: ConfirmarPendenciaAnuncioInput): Promise<PendenciaAnuncioConfirmada> {
  const { supabase, actor, anuncioId, code, precoEsperado, origem } = input;
  if (!isAnuncioInsightCode(code)) throw new ApiHttpError(400, "INSIGHT_CODE_INVALIDO", "Pendência desconhecida.");

  const { data: anuncio, error } = await supabase
    .from("anuncios")
    .select("id, valor_anuncio, carros(preco_original)")
    .eq("id", anuncioId)
    .maybeSingle();
  if (error) {
    console.error("[ANUNCIO_READ_FAILED]", { error });
    throw new ApiHttpError(500, "ANUNCIO_READ_FAILED", "Falha ao carregar o anúncio.");
  }
  if (!anuncio) throw new ApiHttpError(404, "NOT_FOUND", "Anúncio não encontrado.");

  const precoTabela = anuncio.carros?.preco_original ?? null;
  let valorAnterior: number | null = null;
  let valorNovo: number | null = null;

  if (code === ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO && precoTabela != null && precoTabela !== anuncio.valor_anuncio) {
    if (precoEsperado != null && precoEsperado !== precoTabela) {
      throw new ApiHttpError(409, "PRECO_MUDOU", "O preço de tabela mudou. Confira o novo valor e confirme de novo.");
    }
    if (!hasRequiredRole(actor.role, "SECRETARIO")) await exigirPendenciaAberta(supabase, anuncioId);
    describeAudit(origem ? `${CONTEXTO_PRECO_CONFIRMADO} (${origem})` : CONTEXTO_PRECO_CONFIRMADO);
    await updateAnuncio({
      supabase,
      actor,
      id: anuncioId,
      patch: { valor_anuncio: precoTabela },
      priceChangeContext: CONTEXTO_PRECO_CONFIRMADO
    });
    valorAnterior = anuncio.valor_anuncio;
    valorNovo = precoTabela;
  }

  // Depois do preço: a verificação só vale se for mais nova que a última alteração do anúncio.
  const { error: upsertError } = await supabase.from("anuncios_insight_verifications").upsert(
    { anuncio_id: anuncioId, insight_code: code, verified_by: actor.userId, verified_at: new Date().toISOString() },
    { onConflict: "anuncio_id,insight_code" }
  );
  if (upsertError) {
    console.error("[INSIGHT_VERIFY_FAILED]", { error: upsertError });
    throw new ApiHttpError(500, "INSIGHT_VERIFY_FAILED", "Falha ao registrar a confirmação.");
  }

  return { verified: true, id: anuncioId, code, valorAnterior, valorNovo };
}

async function exigirPendenciaAberta(supabase: DomainSupabase, anuncioId: string) {
  const { data, error } = await supabase
    .from("anuncios_operational_insights")
    .select("anuncio_id")
    .eq("anuncio_id", anuncioId)
    .eq("insight_code", ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO)
    .maybeSingle();
  if (error) {
    console.error("[PENDENCIA_READ_FAILED]", { anuncioId, error });
    throw new ApiHttpError(500, "PENDENCIA_READ_FAILED", "Falha ao conferir a pendência.");
  }
  if (!data) throw new ApiHttpError(409, "PENDENCIA_FECHADA", "Esse anúncio não tem pendência de preço aberta.");
}
