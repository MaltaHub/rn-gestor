import { NextRequest } from "next/server";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { ApiHttpError } from "@/lib/api/errors";
import { apiOk } from "@/lib/api/response";
import { noEnvelopeSchema, registrarNoEnvelope } from "@/lib/domain/controle-envelopes/service";

// POST /api/v1/controle-envelopes/:id/devolver -> "Guardado"/"No envelope" para o item/veiculo desta linha.
// Body (opcional, ADM): { retirado_em?: iso8601 } (devolvido_em aceito por compatibilidade).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const { id } = await params;
    const raw = await req.json().catch(() => ({}));
    const parsed = noEnvelopeSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw new ApiHttpError(400, "VALIDATION_FAILED", "Dados invalidos.", parsed.error.flatten());
    }
    const row = await registrarNoEnvelope(supabase, actor, id, parsed.data);
    return apiOk({ row }, { request_id: requestId });
  });
}
