import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { executarAcao } from "@/lib/domain/assistente/service";
import { acaoSchema } from "@/lib/domain/assistente/tipos";

const bodySchema = z.object({ acao: acaoSchema }).strict();

// POST { acao } -> grava o que a pessoa confirmou. Alterar veículo/preço exige SECRETARIO
// (checado por ação em executarAcao); pendência e envelope, VENDEDOR, como nas telas.
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiHttpError(400, "INVALID_PAYLOAD", "Confirmação inválida.");
    return apiOk(await executarAcao({ supabase, actor }, parsed.data.acao), { request_id: requestId });
  });
}
