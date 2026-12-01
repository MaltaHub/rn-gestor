import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";

import { ApiHttpError } from "@/lib/api/errors";
import { apiError, apiOk } from "@/lib/api/response";
import { getSupabaseAdmin } from "@/lib/api/supabase-admin";
import { classificarEventoPush, mensagemPush, type CarroPushEstado } from "@/lib/domain/push/eventos";
import { enviarParaVendedores, pushConfigurado } from "@/lib/domain/push/service";

export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function estadoAntes(value: unknown): CarroPushEstado | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return {
    estado_venda: typeof v.estado_venda === "string" ? v.estado_venda : null,
    em_estoque: typeof v.em_estoque === "boolean" ? v.em_estoque : null,
    proposito: typeof v.proposito === "string" ? v.proposito : null,
    preco_original: typeof v.preco_original === "number" ? v.preco_original : null
  };
}

/**
 * POST /api/v1/internal/push — disparado pela trigger `trg_carros_push_vendedor`
 * (pg_net) com o token interno em `x-cron-token`. Corpo: { carro_id, antes }.
 * Relê o carro (estado DEPOIS do commit), decide o evento e notifica os vendedores.
 */
export async function POST(req: NextRequest) {
  const requestId = randomUUID();
  try {
    const supabase = getSupabaseAdmin();
    const token = req.headers.get("x-cron-token") ?? "";
    const { data: valido, error: tokenError } = await supabase.rpc("fn_cron_token_valido", { p_token: token });
    if (tokenError) {
      console.error("[PUSH_TOKEN_CHECK_FAILED]", { requestId, error: tokenError });
      throw new ApiHttpError(500, "PUSH_TOKEN_CHECK_FAILED", "Falha ao validar o token.");
    }
    if (valido !== true) return apiError(requestId, 401, "UNAUTHORIZED", "Token inválido.");
    if (!pushConfigurado()) return apiOk({ enviado: false, motivo: "nao_configurado" }, { request_id: requestId });

    let body: { carro_id?: unknown; antes?: unknown };
    try {
      body = (await req.json()) as { carro_id?: unknown; antes?: unknown };
    } catch {
      return apiError(requestId, 400, "BAD_BODY", "Payload inválido.");
    }
    const carroId = typeof body.carro_id === "string" && UUID.test(body.carro_id) ? body.carro_id : null;
    if (!carroId) return apiError(requestId, 400, "BAD_BODY", "carro_id inválido.");

    const { data: carro, error } = await supabase
      .from("carros")
      .select("id, placa, estado_venda, em_estoque, proposito, preco_original, ano_fab, ano_mod, modelos(modelo)")
      .eq("id", carroId)
      .maybeSingle();
    if (error) {
      console.error("[PUSH_CARRO_FAILED]", { requestId, error });
      throw new ApiHttpError(500, "PUSH_CARRO_FAILED", "Falha ao ler o veículo.");
    }
    if (!carro) return apiOk({ enviado: false, motivo: "carro_ausente" }, { request_id: requestId });

    const antes = estadoAntes(body.antes);
    const depois = {
      id: carro.id,
      placa: carro.placa,
      modelo: carro.modelos?.modelo ?? null,
      ano_fab: carro.ano_fab,
      ano_mod: carro.ano_mod,
      estado_venda: carro.estado_venda,
      em_estoque: carro.em_estoque,
      proposito: carro.proposito,
      preco_original: carro.preco_original
    };
    const evento = classificarEventoPush(antes, depois);
    if (!evento) return apiOk({ enviado: false, motivo: "sem_evento" }, { request_id: requestId });

    const resultado = await enviarParaVendedores(supabase, mensagemPush(evento, depois, antes?.preco_original ?? null));
    console.info("[PUSH_VENDEDOR]", { requestId, evento, placa: carro.placa, ...resultado });
    return apiOk({ enviado: true, evento, ...resultado }, { request_id: requestId });
  } catch (error) {
    const status = error instanceof ApiHttpError ? error.status : 500;
    const code = error instanceof ApiHttpError ? error.code : "PUSH_ERROR";
    console.error("[PUSH_ERROR]", { requestId, error });
    return apiError(requestId, status, code, error instanceof ApiHttpError ? error.message : "Falha ao notificar.");
  }
}
