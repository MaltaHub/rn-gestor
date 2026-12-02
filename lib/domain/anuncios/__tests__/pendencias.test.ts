import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import { confirmarPendenciaAnuncio, CONTEXTO_PRECO_CONFIRMADO, desconfirmarPrecoAnuncio } from "@/lib/domain/anuncios/pendencias";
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

describe("desconfirmar o preço do anúncio", () => {
  const minutosAtras = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();

  function banco({ por = "u", ha = 5, atual = 40990, contexto = CONTEXTO_PRECO_CONFIRMADO, contextoHa = 5, novo = 40990 } = {}) {
    const apagar = vi.fn();
    const lidos: Record<string, unknown> = {
      anuncios_insight_verifications: { verified_by: por, verified_at: minutosAtras(ha) },
      anuncios: { valor_anuncio: atual },
      price_change_contexts: { old_value: 42990, new_value: novo, context: contexto, created_by: "u", created_at: minutosAtras(contextoHa) }
    };
    const supabase = {
      from: (tabela: string) => {
        const consulta = {
          select: () => consulta,
          eq: () => consulta,
          order: () => consulta,
          limit: () => consulta,
          maybeSingle: async () => ({ data: lidos[tabela], error: null }),
          delete: () => {
            apagar(tabela);
            return Object.assign(Promise.resolve({ error: null }), consulta, { eq: () => consulta });
          }
        };
        return consulta;
      }
    } as never;
    return { supabase, apagar };
  }

  it("volta ao valor de antes, lido do banco, e a pendência reabre", async () => {
    const { supabase, apagar } = banco();
    await expect(desconfirmarPrecoAnuncio({ supabase, actor, anuncioId: ID })).resolves.toEqual({ valor: 42990 });
    expect(vi.mocked(updateAnuncio).mock.calls[0][0]).toMatchObject({ id: ID, patch: { valor_anuncio: 42990 } });
    expect(apagar).toHaveBeenCalledWith("anuncios_insight_verifications");
  });

  it("confirmação que não mudou o preço só reabre", async () => {
    const { supabase, apagar } = banco({ contexto: "zap robertinho", contextoHa: 600 });
    await expect(desconfirmarPrecoAnuncio({ supabase, actor, anuncioId: ID })).resolves.toEqual({ valor: null });
    expect(updateAnuncio).not.toHaveBeenCalled();
    expect(apagar).toHaveBeenCalledOnce();
  });

  it.each([
    ["outra pessoa confirmou", { por: "outro" }, "DESCONFIRMAR_NEGADO"],
    ["passou de 24 horas", { ha: 25 * 60, contextoHa: 25 * 60 }, "DESCONFIRMAR_NEGADO"],
    ["o valor do anúncio mudou depois", { atual: 39990 }, "PRECO_MUDOU"],
    ["houve outra mudança de preço depois", { contexto: "promoção", contextoHa: 1, novo: 39990, atual: 39990 }, "PRECO_MUDOU"]
  ])("%s: recusa sem gravar nada", async (_caso, dados, code) => {
    const { supabase, apagar } = banco(dados);
    await expect(desconfirmarPrecoAnuncio({ supabase, actor, anuncioId: ID })).rejects.toMatchObject({ status: 409, code });
    expect(updateAnuncio).not.toHaveBeenCalled();
    expect(apagar).not.toHaveBeenCalled();
  });
});
