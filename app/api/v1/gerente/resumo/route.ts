import { NextRequest } from "next/server";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { getResumoGerente } from "@/lib/domain/gerente/service";
import { PERIODOS_RESUMO, type PeriodoResumo } from "@/lib/domain/gerente/types";

// GET /api/v1/gerente/resumo?periodo=mes|mes_anterior|90d|12m -> métricas do gerente.
export async function GET(req: NextRequest) {
  return executeAuthorizedApi(req, "GERENTE", async ({ requestId, supabase }) => {
    const periodo = req.nextUrl.searchParams.get("periodo") ?? "mes";
    if (!PERIODOS_RESUMO.includes(periodo as PeriodoResumo)) throw new ApiHttpError(400, "INVALID_PERIOD", "Período inválido.");
    const data = await getResumoGerente(supabase, periodo as PeriodoResumo);
    return apiOk(data, { request_id: requestId });
  });
}
