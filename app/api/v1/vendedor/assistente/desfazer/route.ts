import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { desfazerPendencia } from "@/lib/domain/assistente/desfazer";
import { desfazerSchema } from "@/lib/domain/assistente/tipos";

const bodySchema = z.object({ pendencia: desfazerSchema }).strict();

// POST { pendencia } -> desconfirma o que a própria pessoa confirmou há até 24 h. O valor que volta vem do banco.
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiHttpError(400, "INVALID_PAYLOAD", "Pedido inválido.");
    return apiOk(await desfazerPendencia({ supabase, actor }, parsed.data.pendencia), { request_id: requestId });
  });
}
