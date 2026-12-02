import { NextRequest } from "next/server";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { ApiHttpError } from "@/lib/api/errors";
import { apiOk } from "@/lib/api/response";
import {
  listEstadoAtualByCarro,
  listHistoricoByCarro,
  procuracaoDisponivel,
  registrarPosse,
  registrarPosseSchema
} from "@/lib/domain/controle-envelopes/service";

// GET /api/v1/controle-envelopes?carro_id=...[&include_closed=1]
// `atual` = posse atual de cada item; `rows` = pilha completa (so com include_closed).
export async function GET(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ supabase, requestId }) => {
    const carroId = (req.nextUrl.searchParams.get("carro_id") ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(carroId)) {
      throw new ApiHttpError(400, "MISSING_CARRO_ID", "Informe carro_id.");
    }
    const includeClosed = ["1", "true", "yes"].includes((req.nextUrl.searchParams.get("include_closed") ?? "").toLowerCase());
    const [atual, rows, procuracao] = await Promise.all([
      listEstadoAtualByCarro(supabase, carroId),
      includeClosed ? listHistoricoByCarro(supabase, carroId) : Promise.resolve([]),
      procuracaoDisponivel(supabase, carroId)
    ]);
    // `abertos` = itens fora do envelope (compat. com o cliente antigo).
    const abertos = atual.filter((row) => row.status === "com_usuario");
    return apiOk(
      { atual, abertos, rows, include_closed: includeClosed, procuracao_disponivel: procuracao },
      { request_id: requestId }
    );
  });
}

// POST /api/v1/controle-envelopes -> empilha um registro (observacao obrigatoria) ou "guardado"; overrides ADM no body.
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const body = await req.json().catch(() => null);
    const parsed = registrarPosseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiHttpError(400, "VALIDATION_FAILED", "Dados invalidos.", parsed.error.flatten());
    }
    const row = await registrarPosse(supabase, actor, parsed.data);
    return apiOk({ row }, { request_id: requestId });
  });
}
