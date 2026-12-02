import type { SupabaseClient } from "@supabase/supabase-js";
import webpush, { WebPushError } from "web-push";
import { ApiHttpError } from "@/lib/api/errors";
import type { PushMensagem } from "@/lib/domain/push/eventos";
import type { AparelhoPush } from "@/lib/domain/push/types";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

export type InscricaoPush = { endpoint: string; p256dh: string; auth: string; userAgent: string | null };


const BASE64URL = /^[A-Za-z0-9_-]+=*$/;

// O servidor faz POST no endpoint: só os serviços de push dos navegadores (nada de URL arbitrária).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function hostDePushPermitido(hostname: string) {
  return PUSH_HOSTS.some((pattern) => pattern.test(hostname.toLowerCase()));
}

/** Valida o que o navegador mandou (PushSubscription.toJSON()) antes de gravar. */
export function parseInscricao(body: unknown): InscricaoPush | null {
  if (!body || typeof body !== "object") return null;
  const value = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; userAgent?: unknown };
  const endpoint = typeof value.endpoint === "string" ? value.endpoint.trim() : "";
  const p256dh = typeof value.keys?.p256dh === "string" ? value.keys.p256dh : "";
  const auth = typeof value.keys?.auth === "string" ? value.keys.auth : "";
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || endpoint.length > 1000 || !hostDePushPermitido(url.hostname)) return null;
  if (!BASE64URL.test(p256dh) || p256dh.length > 200 || !BASE64URL.test(auth) || auth.length > 100) return null;
  const userAgent = typeof value.userAgent === "string" ? value.userAgent.slice(0, 300) : null;
  return { endpoint, p256dh, auth, userAgent };
}

export function pushConfigurado(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let vapidPronto = false;
function prepararVapid() {
  if (vapidPronto) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) throw new ApiHttpError(503, "PUSH_NAO_CONFIGURADO", "Notificações não configuradas no servidor.");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://rn-gestor.vercel.app", publicKey, privateKey);
  vapidPronto = true;
}

export async function salvarInscricao(supabase: DomainSupabase, usuarioId: string, inscricao: InscricaoPush) {
  // Endpoint é do aparelho: se outro usuário logar nele, a inscrição passa a ser dele.
  const { error } = await supabase.from("push_inscricoes").upsert(
    {
      usuario_id: usuarioId,
      endpoint: inscricao.endpoint,
      p256dh: inscricao.p256dh,
      auth: inscricao.auth,
      user_agent: inscricao.userAgent
    },
    { onConflict: "endpoint" }
  );
  if (error) {
    console.error("[PUSH_SUBSCRIBE_FAILED]", { error });
    throw new ApiHttpError(500, "PUSH_SUBSCRIBE_FAILED", "Falha ao ligar as notificações.");
  }
}

export async function removerInscricao(supabase: DomainSupabase, usuarioId: string, alvo: { endpoint?: string; id?: string }) {
  let query = supabase.from("push_inscricoes").delete().eq("usuario_id", usuarioId);
  if (alvo.id) query = query.eq("id", alvo.id);
  else if (alvo.endpoint) query = query.eq("endpoint", alvo.endpoint);
  else throw new ApiHttpError(400, "BAD_BODY", "Informe o aparelho.");
  const { error } = await query;
  if (error) {
    console.error("[PUSH_UNSUBSCRIBE_FAILED]", { error });
    throw new ApiHttpError(500, "PUSH_UNSUBSCRIBE_FAILED", "Falha ao desligar as notificações.");
  }
}

export async function listarAparelhos(supabase: DomainSupabase, usuarioId: string): Promise<AparelhoPush[]> {
  const { data, error } = await supabase
    .from("push_inscricoes")
    .select("id, endpoint, user_agent, criado_em, ultimo_envio_em")
    .eq("usuario_id", usuarioId)
    .order("criado_em", { ascending: false });
  if (error) {
    console.error("[PUSH_LIST_FAILED]", { error });
    throw new ApiHttpError(500, "PUSH_LIST_FAILED", "Falha ao listar os aparelhos.");
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    endpoint: row.endpoint,
    userAgent: row.user_agent,
    criadoEm: row.criado_em,
    ultimoEnvioEm: row.ultimo_envio_em
  }));
}

export type ResultadoEnvio = { aparelhos: number; enviados: number; removidos: number; falhas: number };

/**
 * Manda a mensagem para os aparelhos inscritos de usuários aprovados — todos, só os de
 * `opts.usuarioId` (botão "Enviar teste" do Perfil) ou só os de um cargo (`opts.cargo`).
 */
export async function enviarParaVendedores(
  supabase: DomainSupabase,
  mensagem: PushMensagem,
  opts: { usuarioId?: string; cargo?: "ADMINISTRADOR" } = {}
): Promise<ResultadoEnvio> {
  prepararVapid();
  let query = supabase
    .from("push_inscricoes")
    .select("id, endpoint, p256dh, auth, usuarios_acesso!inner(status)")
    .eq("usuarios_acesso.status", "APROVADO");
  if (opts.usuarioId) query = query.eq("usuario_id", opts.usuarioId);
  if (opts.cargo) query = query.eq("usuarios_acesso.cargo", opts.cargo);
  const { data, error } = await query;
  if (error) {
    console.error("[PUSH_TARGETS_FAILED]", { error });
    throw new ApiHttpError(500, "PUSH_TARGETS_FAILED", "Falha ao carregar os aparelhos.");
  }

  const payload = JSON.stringify(mensagem);
  const entregues: string[] = [];
  const mortos: string[] = [];
  let falhas = 0;

  await Promise.all(
    (data ?? []).map(async (row) => {
      try {
        await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 6 * 60 * 60,
          urgency: "normal",
          topic: mensagem.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32)
        });
        entregues.push(row.id);
      } catch (err) {
        // 404/410: o navegador desinscreveu ou o app foi removido — o aparelho sai da lista.
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) mortos.push(row.id);
        else {
          falhas += 1;
          console.error("[PUSH_SEND_FAILED]", { id: row.id, status: err instanceof WebPushError ? err.statusCode : null });
        }
      }
    })
  );

  if (mortos.length > 0) await supabase.from("push_inscricoes").delete().in("id", mortos);
  if (entregues.length > 0) await supabase.from("push_inscricoes").update({ ultimo_envio_em: new Date().toISOString() }).in("id", entregues);

  return { aparelhos: data?.length ?? 0, enviados: entregues.length, removidos: mortos.length, falhas };
}
