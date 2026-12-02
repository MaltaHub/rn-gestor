import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { parseJsonBody } from "@/lib/api/validation";
import { decidirRevisao } from "@/lib/domain/assistente/confirmar";

/** Um lote grava até 20 alterações, uma por uma. */
export const maxDuration = 60;

const bodySchema = z.object({ aprovar: z.boolean() }).strict();

// POST { aprovar } -> decide o pedido retido. Aprovar executa na hora; recusar não grava nada.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return executeAuthorizedApi(req, "ADMINISTRADOR", async ({ actor, supabase, requestId }) => {
    const id = z.string().uuid().safeParse((await params).id);
    if (!id.success) throw new ApiHttpError(400, "INVALID_ID", "Pedido inválido.");
    const { aprovar } = await parseJsonBody(req, bodySchema);
    return apiOk(await decidirRevisao({ supabase, actor }, id.data, aprovar), { request_id: requestId });
  });
}
