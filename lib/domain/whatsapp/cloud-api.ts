import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WhatsApp Cloud API (oficial da Meta): assinatura do webhook, leitura das mensagens
 * e envio. Só servidor. Segredos vêm do ambiente e nunca saem em log.
 */
export type WhatsappConfig = {
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  phoneNumberId: string;
  graphVersion: string;
};

export function lerConfigWhatsapp(): WhatsappConfig | null {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !appSecret || !verifyToken || !phoneNumberId) return null;
  return { accessToken, appSecret, verifyToken, phoneNumberId, graphVersion: process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v23.0" };
}

export function textosIguais(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** `X-Hub-Signature-256: sha256=<hex>` = HMAC-SHA256 do corpo CRU com o segredo do app. */
export function assinaturaValida(corpoCru: string, cabecalho: string | null, appSecret: string): boolean {
  if (!cabecalho?.startsWith("sha256=")) return false;
  const esperado = `sha256=${createHmac("sha256", appSecret).update(corpoCru, "utf8").digest("hex")}`;
  return textosIguais(esperado, cabecalho);
}

export type MensagemRecebida = {
  id: string;
  /** wa_id de quem mandou: é para ele que a resposta vai. */
  de: string;
  tipo: string;
  texto: string | null;
};

type WebhookCorpo = {
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string } }>;
      };
    }>;
  }>;
};

/** Só mensagens destinadas ao NOSSO número (o mesmo app pode receber eventos de outros). */
export function extrairMensagens(corpo: unknown, phoneNumberId: string): MensagemRecebida[] {
  const mensagens: MensagemRecebida[] = [];
  for (const entry of (corpo as WebhookCorpo)?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || change.value?.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const mensagem of change.value.messages ?? []) {
        if (!mensagem.id || !mensagem.from) continue;
        mensagens.push({
          id: mensagem.id,
          de: mensagem.from,
          tipo: mensagem.type ?? "desconhecido",
          texto: mensagem.text?.body ?? mensagem.button?.text ?? null
        });
      }
    }
  }
  return mensagens;
}

export type EnvioWhatsapp =
  | { tipo: "texto"; texto: string }
  | { tipo: "documento"; url: string; nomeArquivo: string; legenda?: string }
  | { tipo: "imagem"; url: string; legenda?: string }
  | { tipo: "documento_bytes"; bytes: Uint8Array; mime: string; nomeArquivo: string; legenda?: string };

async function graph(config: WhatsappConfig, caminho: string, init: RequestInit): Promise<Record<string, unknown>> {
  const resposta = await fetch(`https://graph.facebook.com/${config.graphVersion}/${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.accessToken}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000)
  });
  const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    const erro = (corpo.error ?? {}) as { code?: number; message?: string };
    throw new Error(`WHATSAPP_SEND_FAILED ${resposta.status} ${erro.code ?? ""} ${String(erro.message ?? "").slice(0, 200)}`.trim());
  }
  return corpo;
}

async function subirMidia(config: WhatsappConfig, bytes: Uint8Array, mime: string, nomeArquivo: string): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), nomeArquivo);
  const corpo = await graph(config, `${config.phoneNumberId}/media`, { method: "POST", body: form });
  if (typeof corpo.id !== "string") throw new Error("WHATSAPP_MEDIA_SEM_ID");
  return corpo.id;
}

export async function enviarWhatsapp(config: WhatsappConfig, para: string, envio: EnvioWhatsapp): Promise<void> {
  let mensagem: Record<string, unknown>;
  switch (envio.tipo) {
    case "texto":
      mensagem = { type: "text", text: { body: envio.texto.slice(0, 4000), preview_url: false } };
      break;
    case "documento":
      mensagem = { type: "document", document: { link: envio.url, filename: envio.nomeArquivo, caption: envio.legenda } };
      break;
    case "imagem":
      mensagem = { type: "image", image: { link: envio.url, caption: envio.legenda } };
      break;
    case "documento_bytes": {
      const id = await subirMidia(config, envio.bytes, envio.mime, envio.nomeArquivo);
      mensagem = { type: "document", document: { id, filename: envio.nomeArquivo, caption: envio.legenda } };
      break;
    }
  }
  await graph(config, `${config.phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: para, ...mensagem })
  });
}
