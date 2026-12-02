import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { confirmarAcao, decidirRevisao } from "@/lib/domain/assistente/confirmar";
import { avisarSolicitante, devolverRevisao, pendentesDoUsuario, registrarRevisao, reivindicarRevisao } from "@/lib/domain/assistente/revisoes";
import { carregarVeiculo, executarAcao } from "@/lib/domain/assistente/service";
import type { AcaoAssistente } from "@/lib/domain/assistente/tipos";

vi.mock("@/lib/domain/assistente/revisoes", () => ({
  avisarSolicitante: vi.fn(),
  devolverRevisao: vi.fn(),
  pendentesDoUsuario: vi.fn(async () => []),
  registrarRevisao: vi.fn(),
  reivindicarRevisao: vi.fn()
}));
vi.mock("@/lib/domain/assistente/service", () => ({ carregarLocais: vi.fn(async () => []), carregarVeiculo: vi.fn(), executarAcao: vi.fn() }));

const CARRO = "11111111-1111-4111-8111-111111111111";
const ANUNCIO = "22222222-2222-4222-8222-222222222222";
const REVISAO = "33333333-3333-4333-8333-333333333333";

const ator = (role: ActorContext["role"]): ActorContext => ({ authUserId: "a", role, status: "APROVADO", userId: "u", userName: "Teste", userEmail: null });

/** Auditoria (gravações recentes) e histórico de preço; o resto é simulado. */
function banco({ gravacoes = 0, preco24h = null as number | null } = {}) {
  const lotes = Array.from({ length: gravacoes }, (_, indice) => ({ lote_id: `lote-${indice}` }));
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    ilike: () => consulta,
    gte: () => consulta,
    order: () => consulta,
    limit: () => Object.assign(Promise.resolve({ data: lotes, error: null }), consulta),
    maybeSingle: async () => ({ data: preco24h == null ? null : { old_value: preco24h }, error: null })
  };
  return { from: () => consulta } as never;
}

const veiculo = (preco = 42_990, anuncio: number | null = 42_990) =>
  ({
    id: CARRO,
    placa: "ABC1D23",
    modelo: "ONIX 1.0",
    cor: "PRETO",
    anoFab: 2020,
    anoMod: 2021,
    km: 30_500,
    preco,
    anuncio: anuncio == null ? null : { id: ANUNCIO, valor: anuncio }
  }) as never;

const preco = (para: number): AcaoAssistente => ({
  tipo: "preco",
  carroId: CARRO,
  motivo: "altere o onix",
  alvo: "ambos",
  para,
  de: { tabela: 42_990, anuncio: 42_990 }
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(carregarVeiculo).mockResolvedValue(veiculo());
  vi.mocked(executarAcao).mockResolvedValue({ texto: "Pronto.", proximo: null });
  vi.mocked(pendentesDoUsuario).mockResolvedValue([]);
});

describe("confirmarAcao: o que espera o administrador", () => {
  it("mudança comum grava na hora", async () => {
    await confirmarAcao({ supabase: banco(), actor: ator("SECRETARIO") }, preco(40_990));
    expect(executarAcao).toHaveBeenCalledOnce();
    expect(registrarRevisao).not.toHaveBeenCalled();
  });

  it("preço que muda mais de R$ 5.000 não grava: vai para o administrador, com as linhas refeitas no servidor", async () => {
    const resultado = await confirmarAcao({ supabase: banco(), actor: ator("GERENTE") }, preco(30_000));
    expect(executarAcao).not.toHaveBeenCalled();
    expect(resultado.texto).toContain("Enviado ao administrador");
    const dados = vi.mocked(registrarRevisao).mock.calls[0][2];
    expect(dados.motivos).toEqual(["PRECO"]);
    expect(dados.proposta.acao).toMatchObject({ tipo: "preco", para: 30_000, de: { tabela: 42_990, anuncio: 42_990 } });
    expect(dados.proposta.linhas).toHaveLength(2);
  });

  it("vários passos pequenos em 24 h contam juntos", async () => {
    await confirmarAcao({ supabase: banco({ preco24h: 47_000 }), actor: ator("SECRETARIO") }, preco(40_990));
    expect(registrarRevisao).toHaveBeenCalledOnce();
  });

  it("pendência de preço acima do limite também é retida; anúncio de outro veículo é recusado", async () => {
    vi.mocked(carregarVeiculo).mockResolvedValue(veiculo(30_000, 42_990));
    const acao: AcaoAssistente = { tipo: "pendencia_preco", carroId: CARRO, motivo: "", anuncioId: ANUNCIO, para: 30_000 };
    await confirmarAcao({ supabase: banco(), actor: ator("VENDEDOR") }, acao);
    expect(vi.mocked(registrarRevisao).mock.calls[0][2].motivos).toEqual(["PRECO"]);
    await expect(confirmarAcao({ supabase: banco(), actor: ator("VENDEDOR") }, { ...acao, anuncioId: REVISAO })).rejects.toMatchObject({ status: 409 });
  });

  it("da 6ª gravação em 10 minutos em diante, retém", async () => {
    const km: AcaoAssistente = { tipo: "km", carroId: CARRO, motivo: "", para: 31_000, de: 30_500 };
    await confirmarAcao({ supabase: banco({ gravacoes: 4 }), actor: ator("SECRETARIO") }, km);
    expect(executarAcao).toHaveBeenCalledOnce();
    await confirmarAcao({ supabase: banco({ gravacoes: 5 }), actor: ator("SECRETARIO") }, km);
    expect(executarAcao).toHaveBeenCalledOnce();
    expect(vi.mocked(registrarRevisao).mock.calls[0][2].motivos).toEqual(["SEGUIDAS"]);
  });

  it("quem não pode alterar nem enfileira; o administrador não retém a si mesmo", async () => {
    await expect(confirmarAcao({ supabase: banco(), actor: ator("VENDEDOR") }, preco(30_000))).rejects.toMatchObject({ status: 403 });
    expect(registrarRevisao).not.toHaveBeenCalled();
    await confirmarAcao({ supabase: banco({ gravacoes: 50 }), actor: ator("ADMINISTRADOR") }, preco(30_000));
    expect(executarAcao).toHaveBeenCalledOnce();
  });

  it("o mesmo pedido já pendente não entra de novo", async () => {
    const ctx = { supabase: banco(), actor: ator("SECRETARIO") };
    await confirmarAcao(ctx, preco(30_000));
    vi.mocked(pendentesDoUsuario).mockResolvedValue([vi.mocked(registrarRevisao).mock.calls[0][2].proposta]);
    const resultado = await confirmarAcao(ctx, { ...preco(30_000), motivo: "de novo" });
    expect(resultado.texto).toContain("já está com o administrador");
    expect(registrarRevisao).toHaveBeenCalledOnce();
  });
});

describe("decidirRevisao", () => {
  const revisao = {
    proposta: { veiculo: { carroId: CARRO, placa: "ABC1D23", titulo: "ONIX", detalhe: "" }, linhas: [], acao: preco(30_000) },
    solicitante: { nome: "Ana", auth_user_id: "auth-ana" },
    usuarioId: "u-ana"
  };

  it("só o administrador decide", async () => {
    await expect(decidirRevisao({ supabase: banco(), actor: ator("GERENTE") }, REVISAO, true)).rejects.toMatchObject({ status: 403 });
    expect(reivindicarRevisao).not.toHaveBeenCalled();
  });

  it("aprovar executa com o nome de quem pediu e avisa; recusar não grava", async () => {
    vi.mocked(reivindicarRevisao).mockResolvedValue(revisao);
    await decidirRevisao({ supabase: banco(), actor: ator("ADMINISTRADOR") }, REVISAO, true);
    const [, acao, opcoes] = vi.mocked(executarAcao).mock.calls[0];
    expect(acao.motivo).toBe("altere o onix (pedido de Ana, aprovado)");
    expect(opcoes).toEqual({ emNomeDe: "auth-ana" });
    expect(avisarSolicitante).toHaveBeenLastCalledWith(expect.anything(), "u-ana", true, "ABC1D23");

    await decidirRevisao({ supabase: banco(), actor: ator("ADMINISTRADOR") }, REVISAO, false);
    expect(executarAcao).toHaveBeenCalledOnce();
    expect(avisarSolicitante).toHaveBeenLastCalledWith(expect.anything(), "u-ana", false, "ABC1D23");
  });

  it("o valor mudou no meio: o pedido volta a ficar pendente e o erro aparece", async () => {
    vi.mocked(reivindicarRevisao).mockResolvedValue(revisao);
    vi.mocked(executarAcao).mockRejectedValue(new ApiHttpError(409, "MUDOU", "Mudou."));
    await expect(decidirRevisao({ supabase: banco(), actor: ator("ADMINISTRADOR") }, REVISAO, true)).rejects.toMatchObject({ code: "MUDOU" });
    expect(devolverRevisao).toHaveBeenCalledWith(expect.anything(), REVISAO);
    expect(avisarSolicitante).not.toHaveBeenCalled();
  });
});
