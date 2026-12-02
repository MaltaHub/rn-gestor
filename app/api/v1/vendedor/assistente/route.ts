import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { dentroDoLimite } from "@/lib/domain/assistente/interpretar";
import { estadoAssistente, responderPedido, responderTexto } from "@/lib/domain/assistente/service";
import { pedidoSchema } from "@/lib/domain/assistente/tipos";

const bodySchema = z.union([
  z.object({ texto: z.string().trim().min(1).max(300) }).strict(),
  z.object({ pedido: pedidoSchema }).strict()
]);

// GET /api/v1/vendedor/assistente -> pendências (preço do anúncio, fotos, envelopes) e se a IA está ligada.
export async function GET(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) =>
    apiOk(await estadoAssistente({ supabase, actor }), { request_id: requestId })
  );
}

// POST { texto } | { pedido } -> pergunta, proposta ou lista. NUNCA grava (ver /confirmar).
export async function POST(req: NextRequest) {
  return executeAuthorizedApi(req, "VENDEDOR", async ({ actor, supabase, requestId }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiHttpError(400, "INVALID_PAYLOAD", "Pedido inválido (até 300 letras).");
    if (!dentroDoLimite(actor.authUserId ?? "sem-usuario")) {
      throw new ApiHttpError(429, "MUITOS_PEDIDOS", "Muitos pedidos seguidos. Espere um minuto.");
    }
    const resposta =
      "texto" in parsed.data
        ? await responderTexto({ supabase, actor }, parsed.data.texto)
        : await responderPedido({ supabase, actor }, parsed.data.pedido);
    return apiOk(resposta, { request_id: requestId });
  });
}
