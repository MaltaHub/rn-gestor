import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import { confirmarPendenciaAnuncio } from "@/lib/domain/anuncios/pendencias";
import { updateAnuncio } from "@/lib/domain/anuncios/service";

vi.mock("@/lib/domain/anuncios/service", () => ({ updateAnuncio: vi.fn() }));

const ID = "22222222-2222-4222-8222-222222222222";
const actor: ActorContext = { authUserId: "a", role: "VENDEDOR", status: "APROVADO", userId: "u", userName: "Teste", userEmail: null };

function fakeSupabase(anuncio: { valor_anuncio: number | null; preco: number | null } | null, pendente = true) {
  const upsert = vi.fn(async () => ({ error: null }));
  const leitura = {
    select: () => leitura,
    eq: () => leitura,
    maybeSingle: async () => ({
      data: anuncio ? { id: ID, valor_anuncio: anuncio.valor_anuncio, carros: { preco_original: anuncio.preco } } : null,
      error: null
    })
  };
  const pendencia = {
    select: () => pendencia,
    eq: () => pendencia,
    maybeSingle: async () => ({ data: pendente ? { anuncio_id: ID } : null, error: null })
  };
  const tabelas: Record<string, unknown> = { anuncios: leitura, anuncios_operational_insights: pendencia };
  return { upsert, supabase: { from: (tabela: string) => tabelas[tabela] ?? { upsert } } as never };
}

beforeEach(() => vi.clearAllMocks());

describe("confirmar a pendência do anúncio", () => {
  it("preço: grava no anúncio o preço de tabela lido do banco e registra a verificação", async () => {
    const { supabase, upsert } = fakeSupabase({ valor_anuncio: 42990, preco: 40990 });
    const resultado = await confirmarPendenciaAnuncio({ supabase, actor, anuncioId: ID, code: "ATUALIZAR_ANUNCIO" });
    expect(resultado).toMatchObject({ verified: true, valorAnterior: 42990, valorNovo: 40990 });
    expect(vi.mocked(updateAnuncio).mock.calls[0][0]).toMatchObject({ id: ID, patch: { valor_anuncio: 40990 } });
    expect(upsert).toHaveBeenCalledOnce();
  });

  it("sem pendência aberta, o VENDEDOR não muda o preço; quem já edita anúncio (SECRETARIO) muda", async () => {
    const { supabase, upsert } = fakeSupabase({ valor_anuncio: 42990, preco: 40990 }, false);
    const pedido = { supabase, anuncioId: ID, code: "ATUALIZAR_ANUNCIO" };
    await expect(confirmarPendenciaAnuncio({ ...pedido, actor })).rejects.toMatchObject({ status: 409, code: "PENDENCIA_FECHADA" });
    expect(updateAnuncio).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();

    await confirmarPendenciaAnuncio({ ...pedido, actor: { ...actor, role: "SECRETARIO" } });
    expect(updateAnuncio).toHaveBeenCalledOnce();
  });

  it("a tabela mudou depois que a pessoa viu: recusa sem gravar", async () => {
    const { supabase, upsert } = fakeSupabase({ valor_anuncio: 42990, preco: 39990 });
    await expect(confirmarPendenciaAnuncio({ supabase, actor, anuncioId: ID, code: "ATUALIZAR_ANUNCIO", precoEsperado: 40990 })).rejects.toMatchObject({ code: "PRECO_MUDOU" });
    expect(updateAnuncio).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("outra pendência, ou veículo sem preço de tabela, não mexe no valor", async () => {
    const outra = fakeSupabase({ valor_anuncio: 42990, preco: 40990 });
    await confirmarPendenciaAnuncio({ supabase: outra.supabase, actor, anuncioId: ID, code: "APAGAR_ANUNCIO_RECOMENDADO" });
    const semPreco = fakeSupabase({ valor_anuncio: 42990, preco: null });
    await confirmarPendenciaAnuncio({ supabase: semPreco.supabase, actor, anuncioId: ID, code: "ATUALIZAR_ANUNCIO" });
    expect(updateAnuncio).not.toHaveBeenCalled();
  });

  it("código desconhecido e anúncio inexistente são recusados", async () => {
    const { supabase } = fakeSupabase(null);
    await expect(confirmarPendenciaAnuncio({ supabase, actor, anuncioId: ID, code: "QUALQUER" })).rejects.toMatchObject({ status: 400 });
    await expect(confirmarPendenciaAnuncio({ supabase, actor, anuncioId: ID, code: "ATUALIZAR_ANUNCIO" })).rejects.toMatchObject({ status: 404 });
  });
});
