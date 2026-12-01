import { NextRequest } from "next/server";
import { requireRole } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthenticatedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { listarAparelhos, parseInscricao, pushConfigurado, removerInscricao, salvarInscricao } from "@/lib/domain/push/service";

// Notificações do app do vendedor. Cada usuário só vê e mexe nos PRÓPRIOS aparelhos.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function usuarioDe(actor: { userId: string | null }) {
  if (!actor.userId) throw new ApiHttpError(403, "PUSH_SEM_USUARIO", "Entre com seu usuário para ligar as notificações.");
  return actor.userId;
}

async function lerJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiHttpError(400, "BAD_BODY", "Payload inválido.");
  }
}

// GET: aparelhos deste usuário + se o servidor está pronto para enviar.
export async function GET(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, requestId, supabase }) => {
    requireRole(actor, "VENDEDOR");
    const aparelhos = await listarAparelhos(supabase, usuarioDe(actor));
    return apiOk({ configurado: pushConfigurado(), aparelhos }, { request_id: requestId });
  });
}

// POST: liga neste aparelho (corpo = PushSubscription.toJSON() + userAgent).
export async function POST(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, requestId, supabase }) => {
    requireRole(actor, "VENDEDOR");
    const usuarioId = usuarioDe(actor);
    const inscricao = parseInscricao(await lerJson(req));
    if (!inscricao) throw new ApiHttpError(400, "BAD_BODY", "Inscrição de notificação inválida.");
    await salvarInscricao(supabase, usuarioId, inscricao);
    return apiOk({ ok: true }, { request_id: requestId });
  });
}

// DELETE: desliga um aparelho seu ({ endpoint } deste, ou { id } da lista).
export async function DELETE(req: NextRequest) {
  return executeAuthenticatedApi(req, async ({ actor, requestId, supabase }) => {
    requireRole(actor, "VENDEDOR");
    const body = await lerJson(req);
    const alvo = body && typeof body === "object" ? (body as { endpoint?: unknown; id?: unknown }) : {};
    await removerInscricao(supabase, usuarioDe(actor), {
      endpoint: typeof alvo.endpoint === "string" ? alvo.endpoint : undefined,
      id: typeof alvo.id === "string" && UUID.test(alvo.id) ? alvo.id : undefined
    });
    return apiOk({ ok: true }, { request_id: requestId });
  });
}
