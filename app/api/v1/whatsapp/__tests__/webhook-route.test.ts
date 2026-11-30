import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterMock } = vi.hoisted(() => ({ afterMock: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: afterMock }));
vi.mock("@/lib/api/supabase-admin", () => ({ getSupabaseAdmin: () => ({}) }));
vi.mock("@/lib/domain/print-server/estoque-pdf", () => ({ gerarEstoquePdf: vi.fn() }));

const ENV = {
  WHATSAPP_ACCESS_TOKEN: "token-teste",
  WHATSAPP_APP_SECRET: "segredo-teste",
  WHATSAPP_VERIFY_TOKEN: "verifica-teste",
  WHATSAPP_PHONE_NUMBER_ID: "123"
};

beforeEach(() => {
  for (const [chave, valor] of Object.entries(ENV)) vi.stubEnv(chave, valor);
});
afterEach(() => {
  vi.unstubAllEnvs();
  afterMock.mockReset();
});

const corpoComMensagem = JSON.stringify({
  entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "123" }, messages: [{ id: "m1", from: "5511999998888", type: "text", text: { body: "oi" } }] } }] }]
});

function post(corpo: string, assinatura: string | null) {
  return new NextRequest("http://localhost/api/v1/whatsapp/webhook", {
    method: "POST",
    body: corpo,
    headers: assinatura ? { "x-hub-signature-256": assinatura } : {}
  });
}

describe("webhook do WhatsApp", () => {
  it("GET devolve o challenge só com o token de verificação certo", async () => {
    const { GET } = await import("@/app/api/v1/whatsapp/webhook/route");
    const ok = await GET(new NextRequest("http://localhost/x?hub.mode=subscribe&hub.verify_token=verifica-teste&hub.challenge=42"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    const ruim = await GET(new NextRequest("http://localhost/x?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=42"));
    expect(ruim.status).toBe(403);
  });

  it("POST sem assinatura válida é recusado e nada é processado", async () => {
    const { POST } = await import("@/app/api/v1/whatsapp/webhook/route");
    expect((await POST(post(corpoComMensagem, null))).status).toBe(401);
    expect((await POST(post(corpoComMensagem, "sha256=deadbeef"))).status).toBe(401);
    expect(afterMock).not.toHaveBeenCalled();
  });

  it("POST assinado responde 200 e agenda o processamento", async () => {
    const { POST } = await import("@/app/api/v1/whatsapp/webhook/route");
    const assinatura = `sha256=${createHmac("sha256", ENV.WHATSAPP_APP_SECRET).update(corpoComMensagem).digest("hex")}`;
    const res = await POST(post(corpoComMensagem, assinatura));
    expect(res.status).toBe(200);
    expect(afterMock).toHaveBeenCalledOnce();
  });

  it("sem configuração: 503", async () => {
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    const { POST } = await import("@/app/api/v1/whatsapp/webhook/route");
    expect((await POST(post(corpoComMensagem, "sha256=x"))).status).toBe(503);
  });
});
