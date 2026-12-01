import { NextRequest } from "next/server";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { listMovimentacoes } from "@/lib/domain/gerente/service";
import { TIPOS_MOVIMENTO, type TipoMovimento } from "@/lib/domain/gerente/types";

// GET /api/v1/gerente/movimentacoes?tipo=...&cursor=... -> o que aconteceu por último (auditoria do banco).
export async function GET(req: NextRequest) {
  return executeAuthorizedApi(req, "GERENTE", async ({ requestId, supabase }) => {
    const params = req.nextUrl.searchParams;
    const tipo = params.get("tipo") ?? "todos";
    if (!TIPOS_MOVIMENTO.includes(tipo as TipoMovimento)) throw new ApiHttpError(400, "INVALID_FILTER", "Tipo de movimentação inválido.");
    const data = await listMovimentacoes(supabase, { tipo: tipo as TipoMovimento, cursor: params.get("cursor") });
    return apiOk(data, { request_id: requestId });
  });
}
