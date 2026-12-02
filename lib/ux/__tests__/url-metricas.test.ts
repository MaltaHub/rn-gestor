import { describe, expect, it } from "vitest";
import { urlParaMetricas } from "@/lib/ux/url-metricas";

const site = "https://exemplo.vercel.app";

describe("URL enviada às métricas da Vercel", () => {
  it("sem busca, âncora, id, placa nem token de galeria", () => {
    expect(urlParaMetricas(`${site}/redefinir-senha?token_hash=abc#access_token=xyz`)).toBe(`${site}/redefinir-senha`);
    expect(urlParaMetricas(`${site}/vendedor/veiculo/11111111-1111-4111-8111-111111111111`)).toBe(`${site}/vendedor/veiculo/:id`);
    expect(urlParaMetricas(`${site}/galeria/segredo`)).toBe(`${site}/galeria/:token`);
    expect(urlParaMetricas(`${site}/vendedor?placa=ABC1D23`)).toBe(`${site}/vendedor`);
    expect(urlParaMetricas("não é url")).toBe("/");
  });
});
