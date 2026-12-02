import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import { updateAnuncio } from "@/lib/domain/anuncios/service";
import { confirmarPendenciaAnuncio } from "@/lib/domain/anuncios/pendencias";
import { executarAcao } from "@/lib/domain/assistente/service";
import type { AcaoAssistente } from "@/lib/domain/assistente/tipos";
import { updateCarro } from "@/lib/domain/carros/service";
import { registrarPosse } from "@/lib/domain/controle-envelopes/service";

vi.mock("@/lib/domain/carros/service", async (original) => ({ ...(await original<object>()), updateCarro: vi.fn() }));
vi.mock("@/lib/domain/anuncios/service", async (original) => ({ ...(await original<object>()), updateAnuncio: vi.fn() }));
vi.mock("@/lib/domain/anuncios/pendencias", () => ({ confirmarPendenciaAnuncio: vi.fn() }));
vi.mock("@/lib/domain/controle-envelopes/service", async (original) => ({ ...(await original<object>()), registrarPosse: vi.fn() }));

const CARRO = "11111111-1111-4111-8111-111111111111";
const ANUNCIO = "22222222-2222-4222-8222-222222222222";

type Banco = { preco: number; anuncio: number | null };

/** Só a leitura do veículo: o resto passa pelos serviços simulados. */
function fakeSupabase(banco: Banco) {
  const row = () => ({
    id: CARRO,
    placa: "ABC1D23",
    cor: "PRETO",
    ano_fab: 2020,
    ano_mod: 2021,
    hodometro: 30500,
    preco_original: banco.preco,
    local: "Loja 1",
    estado_venda: "DISPONÍVEL",
    proposito: "VENDA",
    em_estoque: true,
    tem_chave_r: true,
    tem_manual: true,
    ano_ipva_pago: 2025,
    tirou_fotos: true,
    modelos: { modelo: "ONIX 1.0" },
    anuncios: banco.anuncio == null ? null : { id: ANUNCIO, valor_anuncio: banco.anuncio }
  });
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: row(), error: null }) };
  return { from: () => consulta } as never;
}

const ator = (role: ActorContext["role"]): ActorContext => ({
  authUserId: "a",
  role,
  status: "APROVADO",
  userId: "u",
  userName: "Teste",
  userEmail: null
});

const preco = (dados: Partial<Extract<AcaoAssistente, { tipo: "preco" }>> = {}): AcaoAssistente => ({
  tipo: "preco",
  carroId: CARRO,
  motivo: "altere o onix para 40.990",
  alvo: "ambos",
  para: 40990,
  de: { tabela: 42990, anuncio: 42990 },
  ...dados
});

let banco: Banco;

beforeEach(() => {
  vi.clearAllMocks();
  banco = { preco: 42990, anuncio: 42990 };
  vi.mocked(updateCarro).mockImplementation(async ({ patch }) => {
    banco.preco = Number(patch.preco_original);
    return {} as never;
  });
  vi.mocked(updateAnuncio).mockImplementation(async ({ patch }) => {
    banco.anuncio = Number(patch.valor_anuncio);
    return {} as never;
  });
});

describe("executarAcao — o que a pessoa confirmou", () => {
  it("VENDEDOR não altera preço nem dado do veículo, mesmo chamando a rota direto", async () => {
    await expect(executarAcao({ supabase: fakeSupabase(banco), actor: ator("VENDEDOR") }, preco())).rejects.toMatchObject({ status: 403 });
    const km: AcaoAssistente = { tipo: "km", carroId: CARRO, motivo: "", para: 1, de: 30500 };
    await expect(executarAcao({ supabase: fakeSupabase(banco), actor: ator("VENDEDOR") }, km)).rejects.toMatchObject({ status: 403 });
    expect(updateCarro).not.toHaveBeenCalled();
  });

  it("tabela e anúncio: grava os dois com o pedido como motivo e não sobra lembrete", async () => {
    const resultado = await executarAcao({ supabase: fakeSupabase(banco), actor: ator("SECRETARIO") }, preco());
    expect(banco).toEqual({ preco: 40990, anuncio: 40990 });
    expect(vi.mocked(updateCarro).mock.calls[0][0].priceChangeContext).toBe("Assistente: altere o onix para 40.990");
    expect(resultado.proximo).toBeNull();
  });

  it("só a tabela: o anúncio fica e o lembrete já traz a confirmação", async () => {
    const resultado = await executarAcao({ supabase: fakeSupabase(banco), actor: ator("SECRETARIO") }, preco({ alvo: "tabela" }));
    expect(banco).toEqual({ preco: 40990, anuncio: 42990 });
    expect(resultado.proximo).toMatchObject({ tipo: "proposta", acao: { tipo: "pendencia_preco", anuncioId: ANUNCIO, para: 40990 } });
  });

  it("o valor mudou enquanto a pessoa confirmava: recusa sem gravar", async () => {
    banco.preco = 41500;
    await expect(executarAcao({ supabase: fakeSupabase(banco), actor: ator("GERENTE") }, preco())).rejects.toMatchObject({ status: 409, code: "MUDOU" });
    expect(updateCarro).not.toHaveBeenCalled();
  });

  it("o anúncio falhou depois da tabela: diz o que ficou gravado", async () => {
    vi.mocked(updateAnuncio).mockRejectedValue(new Error("fora do ar"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const resultado = await executarAcao({ supabase: fakeSupabase(banco), actor: ator("SECRETARIO") }, preco());
    expect(resultado.texto).toContain("NÃO foi gravado");
    expect(resultado.proximo).toMatchObject({ acao: { tipo: "pendencia_preco" } });
    log.mockRestore();
  });

  it("pendência de preço e envelope são do VENDEDOR; o preço nunca vem do cliente", async () => {
    vi.mocked(confirmarPendenciaAnuncio).mockResolvedValue({ verified: true, id: ANUNCIO, code: "ATUALIZAR_ANUNCIO", valorAnterior: 42990, valorNovo: 40990 });
    const ctx = { supabase: fakeSupabase(banco), actor: ator("VENDEDOR") };
    const resultado = await executarAcao(ctx, { tipo: "pendencia_preco", carroId: CARRO, motivo: "", anuncioId: ANUNCIO, para: 40990 });
    expect(resultado.texto).toContain("40.990");
    expect(vi.mocked(confirmarPendenciaAnuncio).mock.calls[0][0]).toMatchObject({ anuncioId: ANUNCIO, precoEsperado: 40990 });

    await executarAcao(ctx, { tipo: "pendencia_envelope", carroId: CARRO, motivo: "", item: "envelope" });
    expect(vi.mocked(registrarPosse).mock.calls[0][2]).toEqual({ carro_id: CARRO, item: "envelope", posse: "no_envelope" });
  });
});
