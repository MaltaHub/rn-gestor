import { NextRequest, NextResponse, after } from "next/server";
import { getSupabaseAdmin } from "@/lib/api/supabase-admin";
import { assinaturaValida, extrairMensagens, lerConfigWhatsapp, textosIguais } from "@/lib/domain/whatsapp/cloud-api";
import { criarWhatsappDeps } from "@/lib/domain/whatsapp/repo";
import { gerarEstoquePdf } from "@/lib/domain/print-server/estoque-pdf";
import { parseAppRole } from "@/lib/domain/access";
import { processarMensagemWhatsapp } from "@/lib/domain/whatsapp/service";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Webhook do WhatsApp Cloud API. Rota PÚBLICA por natureza (quem chama é a Meta):
 * a autenticação é a assinatura HMAC do corpo com o segredo do app. Quem pode pedir
 * o quê é decidido depois, em processarMensagemWhatsapp (lista de números + cargo).
 */

// GET: verificação da URL no painel da Meta (hub.challenge).
export async function GET(req: NextRequest) {
  const config = lerConfigWhatsapp();
  const params = req.nextUrl.searchParams;
  const token = params.get("hub.verify_token") ?? "";
  if (!config || params.get("hub.mode") !== "subscribe" || !textosIguais(token, config.verifyToken)) {
    return new NextResponse("forbidden", { status: 403 });
  }
  return new NextResponse(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

// POST: eventos. Responde 200 na hora (a Meta reenvia se demorar) e processa depois.
export async function POST(req: NextRequest) {
  const config = lerConfigWhatsapp();
  if (!config) return new NextResponse("not configured", { status: 503 });

  const corpoCru = await req.text();
  if (!assinaturaValida(corpoCru, req.headers.get("x-hub-signature-256"), config.appSecret)) {
    return new NextResponse("invalid signature", { status: 401 });
  }

  let corpo: unknown;
  try {
    corpo = JSON.parse(corpoCru);
  } catch {
    return new NextResponse("invalid json", { status: 400 });
  }

  const mensagens = extrairMensagens(corpo, config.phoneNumberId);
  if (mensagens.length > 0) {
    after(async () => {
      const supabase = getSupabaseAdmin();
      const deps = criarWhatsappDeps(supabase, config, {
        // Mesmo acesso de quem pediu (o serviço já validou VENDEDOR+ e conta aprovada).
        gerarEstoque: (termo, usuario) =>
          gerarEstoquePdf({
            supabase,
            termo,
            actor: { authUserId: null, role: parseAppRole(usuario.cargo) ?? "VENDEDOR", status: usuario.status, userId: usuario.id, userName: usuario.nome, userEmail: null }
          })
      });
      for (const mensagem of mensagens) {
        await processarMensagemWhatsapp(mensagem, deps).catch((error: unknown) => {
          console.error("[WHATSAPP_WEBHOOK_FAILED]", { mensagemId: mensagem.id, error: error instanceof Error ? error.message : String(error) });
        });
      }
    });
  }
  return NextResponse.json({ ok: true });
}
