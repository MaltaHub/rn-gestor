import { NextRequest } from "next/server";
import { requireRole } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthenticatedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { enviarParaVendedores } from "@/lib/domain/push/service";

// POST: notificação de teste SÓ para os aparelhos do próprio usuário (confere que está chegando).
export async function POST(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, requestId, supabase }) => {
    requireRole(actor, "VENDEDOR");
    if (!actor.userId) throw new ApiHttpError(403, "PUSH_SEM_USUARIO", "Entre com seu usuário para testar as notificações.");
    const resultado = await enviarParaVendedores(
      supabase,
      { title: "Notificações ligadas ✅", body: "É assim que chegam os avisos de veículo novo e de preço alterado.", url: "/vendedor/perfil", tag: "teste" },
      { usuarioId: actor.userId }
    );
    return apiOk(resultado, { request_id: requestId });
  });
}
