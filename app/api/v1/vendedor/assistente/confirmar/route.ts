import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { confirmarAcao } from "@/lib/domain/assistente/confirmar";
import { acaoSchema } from "@/lib/domain/assistente/tipos";

const bodySchema = z.object({ acao: acaoSchema }).strict();

// POST { acao } -> grava o que a pessoa confirmou, ou retém para o ADMINISTRADOR (preço acima do
// limite, gravações seguidas). Alterar veículo/preço exige SECRETARIO; pendência e envelope, VENDEDOR.
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiHttpError(400, "INVALID_PAYLOAD", "Confirmação inválida.");
    return apiOk(await confirmarAcao({ supabase, actor }, parsed.data.acao), { request_id: requestId });
  });
}
