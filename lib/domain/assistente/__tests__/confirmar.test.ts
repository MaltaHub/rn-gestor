import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { confirmarAcoes, decidirRevisao } from "@/lib/domain/assistente/confirmar";
import { avisarSolicitante, devolverRevisao, pendentesDoUsuario, registrarRevisao, reivindicarRevisao } from "@/lib/domain/assistente/revisoes";
import { carregarVeiculo, executarAcao } from "@/lib/domain/assistente/service";
import type { AcaoAssistente } from "@/lib/domain/assistente/tipos";

vi.mock("@/lib/domain/assistente/revisoes", async (original) => ({
  ...(await original<object>()),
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

const CARRO_2 = "44444444-4444-4444-8444-444444444444";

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

const confirmarAcao = (ctx: Parameters<typeof confirmarAcoes>[0], acao: AcaoAssistente) => confirmarAcoes(ctx, [acao]);

const mudaKm = (carroId: string, para: number): AcaoAssistente => ({ tipo: "km", carroId, motivo: "km dos dois", para, de: 30_500 });
const LOTE = [mudaKm(CARRO, 31_000), mudaKm(CARRO_2, 32_000)];

/** Dois carros diferentes no estoque. */
function doisCarros() {
  vi.mocked(carregarVeiculo).mockImplementation(async (_supabase, id) => ({ ...(veiculo() as object), id, placa: id === CARRO ? "ABC1D23" : "DEF4G56" }) as never);
}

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
    expect(dados.itens).toHaveLength(1);
    expect(dados.itens[0].acao).toMatchObject({ tipo: "preco", para: 30_000, de: { tabela: 42_990, anuncio: 42_990 } });
    expect(dados.itens[0].linhas).toHaveLength(2);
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
    vi.mocked(pendentesDoUsuario).mockResolvedValue([vi.mocked(registrarRevisao).mock.calls[0][2].itens]);
    const resultado = await confirmarAcao(ctx, { ...preco(30_000), motivo: "de novo" });
    expect(resultado.texto).toContain("já está com o administrador");
    expect(registrarRevisao).toHaveBeenCalledOnce();
  });
});

describe("confirmarAcoes: vários de uma vez", () => {
  it("vários veículos sempre esperam o administrador, num pedido só; repetir não duplica", async () => {
    doisCarros();
    const ctx = { supabase: banco(), actor: ator("GERENTE") };
    const resultado = await confirmarAcoes(ctx, LOTE);
    expect(resultado).toMatchObject({ retido: true });
    expect(executarAcao).not.toHaveBeenCalled();
    const dados = vi.mocked(registrarRevisao).mock.calls[0][2];
    expect(dados.motivos).toEqual(["VARIOS"]);
    expect(dados.itens.map((item) => [item.veiculo.placa, item.linhas[0].para])).toEqual([
      ["ABC1D23", "31.000"],
      ["DEF4G56", "32.000"]
    ]);
    vi.mocked(pendentesDoUsuario).mockResolvedValue([dados.itens]);
    expect((await confirmarAcoes(ctx, LOTE)).texto).toContain("já está com o administrador");
    expect(registrarRevisao).toHaveBeenCalledOnce();
  });

  it("o vendedor não enfileira lote; pendência e envelope não entram em lote; o administrador grava direto", async () => {
    doisCarros();
    await expect(confirmarAcoes({ supabase: banco(), actor: ator("VENDEDOR") }, LOTE)).rejects.toMatchObject({ status: 403 });
    const comEnvelope: AcaoAssistente[] = [...LOTE, { tipo: "pendencia_envelope", carroId: CARRO, motivo: "", item: "envelope" }];
    await expect(confirmarAcoes({ supabase: banco(), actor: ator("ADMINISTRADOR") }, comEnvelope)).rejects.toMatchObject({ code: "LOTE_INVALIDO" });
    expect(registrarRevisao).not.toHaveBeenCalled();
    await confirmarAcoes({ supabase: banco(), actor: ator("ADMINISTRADOR") }, LOTE);
    expect(executarAcao).toHaveBeenCalledTimes(2);
  });

  it("dois dados do mesmo veículo não são lote, mas cada gravação conta no limite de seguidas", async () => {
    const acoes = [mudaKm(CARRO, 31_000), { tipo: "ipva_pago", carroId: CARRO, motivo: "", para: new Date().getFullYear() } as AcaoAssistente];
    await confirmarAcoes({ supabase: banco({ gravacoes: 3 }), actor: ator("SECRETARIO") }, acoes);
    expect(executarAcao).toHaveBeenCalledTimes(2);
    await expect(confirmarAcoes({ supabase: banco({ gravacoes: 4 }), actor: ator("SECRETARIO") }, acoes)).resolves.toMatchObject({ retido: true });
    expect(vi.mocked(registrarRevisao).mock.calls[0][2].motivos).toEqual(["SEGUIDAS"]);
  });

  it("uma mudança que não vale mais no meio recusa o lote inteiro: nada é enfileirado", async () => {
    doisCarros();
    const acoes = [...LOTE, mudaKm(CARRO_2, 32_000)];
    await expect(confirmarAcoes({ supabase: banco(), actor: ator("GERENTE") }, acoes)).rejects.toMatchObject({ code: "MUDOU" });
    expect(registrarRevisao).not.toHaveBeenCalled();
  });
});

describe("decidirRevisao", () => {
  const item = (acao: AcaoAssistente, placa = "ABC1D23") => ({ veiculo: { carroId: acao.carroId, placa, titulo: "ONIX", detalhe: "" }, linhas: [], acao });
  const revisao = {
    itens: [item(preco(30_000))],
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
    expect(avisarSolicitante).toHaveBeenLastCalledWith(expect.anything(), "u-ana", "aprovada", "ABC1D23");

    await decidirRevisao({ supabase: banco(), actor: ator("ADMINISTRADOR") }, REVISAO, false);
    expect(executarAcao).toHaveBeenCalledOnce();
    expect(avisarSolicitante).toHaveBeenLastCalledWith(expect.anything(), "u-ana", "recusada", "ABC1D23");
  });

  it("lote: grava o que der, diz o que faltou; só volta a pendente se nada foi gravado", async () => {
    doisCarros();
    vi.mocked(reivindicarRevisao).mockResolvedValue({ ...revisao, itens: [item(LOTE[0]), item(LOTE[1], "DEF4G56")] });
    vi.mocked(executarAcao).mockResolvedValueOnce({ texto: "Pronto.", proximo: null }).mockRejectedValueOnce(new ApiHttpError(409, "MUDOU", "O KM mudou."));
    const ctx = { supabase: banco(), actor: ator("ADMINISTRADOR") };
    const { texto } = await decidirRevisao(ctx, REVISAO, true);
    expect(texto).toContain("Pronto: ABC1D23.");
    expect(texto).toContain("DEF4G56: O KM mudou.");
    expect(devolverRevisao).not.toHaveBeenCalled();
    expect(avisarSolicitante).toHaveBeenLastCalledWith(expect.anything(), "u-ana", "parcial", "2 veículos");

    vi.mocked(executarAcao).mockRejectedValue(new ApiHttpError(409, "MUDOU", "O KM mudou."));
    await expect(decidirRevisao(ctx, REVISAO, true)).rejects.toMatchObject({ code: "MUDOU" });
    expect(devolverRevisao).toHaveBeenCalledOnce();
  });

  it("o valor mudou no meio: o pedido volta a ficar pendente e o erro aparece", async () => {
    vi.mocked(reivindicarRevisao).mockResolvedValue(revisao);
    vi.mocked(executarAcao).mockRejectedValue(new ApiHttpError(409, "MUDOU", "Mudou."));
    await expect(decidirRevisao({ supabase: banco(), actor: ator("ADMINISTRADOR") }, REVISAO, true)).rejects.toMatchObject({ code: "MUDOU" });
    expect(devolverRevisao).toHaveBeenCalledWith(expect.anything(), REVISAO);
    expect(avisarSolicitante).not.toHaveBeenCalled();
  });
});
