import { NextRequest } from "next/server";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { carregarPainel } from "@/lib/domain/painel/service";

// GET /api/v1/admin/painel -> pedidos do assistente para aprovar + métricas do projeto.
export async function GET(req: NextRequest) {
  return executeAuthorizedApi(req, "ADMINISTRADOR", async ({ supabase, requestId }) =>
    apiOk(await carregarPainel(supabase), { request_id: requestId })
  );
}
