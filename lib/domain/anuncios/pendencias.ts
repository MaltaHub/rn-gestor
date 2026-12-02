import type { SupabaseClient } from "@supabase/supabase-js";
import { describeAudit } from "@/lib/api/audit-context";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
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
 * AQUI: o cliente nunca manda o valor. As demais só registram a verificação.
 */
export async function confirmarPendenciaAnuncio(input: ConfirmarPendenciaAnuncioInput): Promise<PendenciaAnuncioConfirmada> {
  const { supabase, actor, anuncioId, code, precoEsperado } = input;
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
    describeAudit(CONTEXTO_PRECO_CONFIRMADO);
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
