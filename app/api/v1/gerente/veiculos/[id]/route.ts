import { NextRequest } from "next/server";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { getFichaGerente } from "@/lib/domain/gerente/service";

// GET /api/v1/gerente/veiculos/:id -> ficha completa do veículo para o gerente.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return executeAuthorizedApi(req, "GERENTE", async ({ requestId, supabase }) => {
    const { id } = await params;
    const data = await getFichaGerente(supabase, id);
    return apiOk(data, { request_id: requestId });
  });
}
