import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { confirmarAcoes } from "@/lib/domain/assistente/confirmar";
import { MAX_LOTE, acaoSchema } from "@/lib/domain/assistente/tipos";

export const maxDuration = 60;

const bodySchema = z.union([
  z.object({ acao: acaoSchema }).strict(),
  z.object({ acoes: z.array(acaoSchema).min(1).max(MAX_LOTE) }).strict()
]);

// POST { acao } | { acoes } -> grava o que a pessoa confirmou, ou retém para o ADMINISTRADOR (preço
// acima do limite, gravações seguidas, vários veículos de uma vez). Alterar veículo/preço exige SECRETARIO; pendência e envelope, VENDEDOR.
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiHttpError(400, "INVALID_PAYLOAD", "Confirmação inválida.");
    return apiOk(await confirmarAcoes({ supabase, actor }, "acao" in parsed.data ? [parsed.data.acao] : parsed.data.acoes), { request_id: requestId });
  });
}
