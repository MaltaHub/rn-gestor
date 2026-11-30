import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const fromMock = vi.fn();

vi.mock("@/lib/api/supabase-admin", () => ({
  getSupabaseAdmin: () => ({ from: fromMock })
}));

function asRole(url: string, role: string, init: { method?: string; body?: string } = {}) {
  return new NextRequest(url, { ...init, headers: { "x-user-role": role, "x-user-id": "u-1" } });
}

describe("explorer de Arquivos fora do alcance do VENDEDOR", () => {
  it("GET /files/index devolve 403 para VENDEDOR sem tocar no banco", async () => {
    const { GET } = await import("@/app/api/v1/files/index/route");
    const res = await GET(asRole("http://localhost/api/v1/files/index", "VENDEDOR"));
    expect(res.status).toBe(403);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("POST /files/sign devolve 403 para VENDEDOR sem tocar no banco", async () => {
    const { POST } = await import("@/app/api/v1/files/sign/route");
    const res = await POST(
      asRole("http://localhost/api/v1/files/sign", "VENDEDOR", {
        method: "POST",
        body: JSON.stringify({ fileIds: ["00000000-0000-0000-0000-000000000001"], variant: "thumb" })
      })
    );
    expect(res.status).toBe(403);
    expect(fromMock).not.toHaveBeenCalled();
  });
});
