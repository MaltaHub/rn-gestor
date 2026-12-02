import { NextRequest } from "next/server";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { confirmarPendenciaAnuncio } from "@/lib/domain/anuncios/pendencias";

/** Confirmar a pendência do anúncio. Na de preço, o valor gravado passa a ser o de tabela. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, requestId, supabase }) => {
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
    const resultado = await confirmarPendenciaAnuncio({
      supabase,
      actor,
      anuncioId: id,
      code: body?.code ?? "ATUALIZAR_ANUNCIO"
    });
    return apiOk(resultado, { request_id: requestId });
  });
}
