import { NextRequest } from "next/server";
import { executeAuthenticatedApi } from "@/lib/api/execute";
import { ApiHttpError } from "@/lib/api/errors";
import { apiOk } from "@/lib/api/response";
import { carregarWorkbook, salvarWorkbook, salvarWorkbookSchema } from "@/lib/domain/playground/workbook-service";

// GET /api/v1/playground/workbook -> { workbook, revisao, updated_at } do usuario logado (ou null).
export async function GET(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, supabase, requestId }) => {
    const record = await carregarWorkbook(supabase, actor);
    return apiOk({ record }, { request_id: requestId });
  });
}

// PUT /api/v1/playground/workbook -> grava a pasta do usuario logado (409 se a nuvem mudou).
export async function PUT(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, supabase, requestId }) => {
    const body = await req.json().catch(() => null);
    const parsed = salvarWorkbookSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiHttpError(400, "VALIDATION_FAILED", "Pasta do Playground invalida.");
    }
    const saved = await salvarWorkbook(supabase, actor, parsed.data);
    return apiOk({ revisao: saved.revisao, updated_at: saved.updated_at }, { request_id: requestId });
  });
}
