import { describe, expect, it } from "vitest";
import { precisaTocarLogin } from "@/lib/api/access-users";

describe("precisaTocarLogin", () => {
  const agora = Date.parse("2026-12-02T15:00:00Z");

  it("não grava de novo dentro de 15 minutos", () => {
    expect(precisaTocarLogin("2026-12-02T14:50:00Z", agora)).toBe(false);
    expect(precisaTocarLogin("2026-12-02T14:45:00Z", agora)).toBe(true);
  });

  it("sem login anterior (ou inválido) grava", () => {
    expect(precisaTocarLogin(null, agora)).toBe(true);
    expect(precisaTocarLogin("x", agora)).toBe(true);
  });
});
