import { describe, expect, it } from "vitest";
import { contextosDoVeiculo, type LinhaContexto } from "@/lib/domain/assistente/contextos";
import { documentoPorRegra } from "@/lib/domain/assistente/documentos";
import { PEDIDO_VAZIO, dentroDoLimite, interpretarPorRegra, pedidoDaSaida } from "@/lib/domain/assistente/interpretar";
import {
  cargoPermite,
  localizar,
  proporAlteracao,
  proporPendenciaPreco,
  proporRegistroEnvelope,
  textoPendencias
} from "@/lib/domain/assistente/propostas";
import { acaoSchema, desfazerSchema, pedidoSchema, type Pedido } from "@/lib/domain/assistente/tipos";
import { encontrarVeiculos, type VeiculoAssistente } from "@/lib/domain/assistente/veiculos";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function carro(n: number, dados: Partial<VeiculoAssistente>): VeiculoAssistente {
  return {
    id: uuid(n),
    placa: `ABC1D0${n}`,
    modelo: "ONIX 1.0 LT",
    cor: "PRETO",
    anoFab: 2020,
    anoMod: 2021,
    km: 30500,
    preco: 42990,
    local: "Loja 1",
    chaveReserva: true,
    manual: null,
    anoIpvaPago: 2025,
    temFotos: true,
    vitrine: true,
    estadoVenda: "DISPONÍVEL",
    anuncio: { id: uuid(90 + n), valor: 42990 },
    ...dados
  };
}

const ONIX_30 = carro(1, {});
const ONIX_80 = carro(2, { km: 80200 });
const ONIX_BRANCO = carro(3, { cor: "BRANCA", km: 30100 });
const TCROSS = carro(4, { modelo: "T-CROSS 200 TSI", cor: "CINZA", km: 12000, preco: 98000, anuncio: null });
const ESTOQUE = [ONIX_30, ONIX_80, ONIX_BRANCO, TCROSS];

const descricao = (dados: Partial<Pedido["veiculo"]>): Pedido["veiculo"] => ({ ...PEDIDO_VAZIO.veiculo, ...dados });
const pedido = (dados: Partial<Pedido>): Pedido => ({ ...PEDIDO_VAZIO, acao: "alterar", texto: "altere", ...dados });
const ctx = { locais: ["Loja 1", "Galpão"], anoAtual: 2026 };

describe("achar o veículo", () => {
  it("'ônix preto 30km' acha um só (30km = 30 mil)", () => {
    for (const km of [30, 30000]) {
      const achado = encontrarVeiculos(descricao({ modelo: "ônix", cor: "preto", km }), ESTOQUE);
      expect(achado).toMatchObject({ exato: true, total: 1 });
      expect(achado.veiculos[0].id).toBe(ONIX_30.id);
    }
  });

  it("aceita gênero da cor, marca junto, hífen e uma letra trocada; palavra curta só inteira", () => {
    expect(encontrarVeiculos(descricao({ modelo: "chevrolet onyx", cor: "branco" }), ESTOQUE).veiculos).toEqual([ONIX_BRANCO]);
    expect(encontrarVeiculos(descricao({ modelo: "tcross" }), ESTOQUE).veiculos).toEqual([TCROSS]);
    expect(encontrarVeiculos(descricao({ modelo: "onix ltz" }), ESTOQUE).veiculos).toEqual([]);
  });

  it("mais de um: pergunta qual; nunca escolhe sozinho", () => {
    const achado = localizar(pedido({ veiculo: descricao({ modelo: "onix", cor: "preto" }) }), ESTOQUE);
    expect("resposta" in achado && achado.resposta).toMatchObject({ tipo: "escolher" });
  });

  it("nada exato: sugere sem o km, e mesmo uma sugestão só é pergunta", () => {
    const achado = localizar(pedido({ veiculo: descricao({ modelo: "t-cross", km: 60000 }) }), ESTOQUE);
    expect("resposta" in achado && achado.resposta).toMatchObject({ tipo: "escolher", texto: expect.stringContaining("Não achei exatamente") });
  });

  it("modelo e placa não são soltos; sem descrição, pergunta", () => {
    expect(encontrarVeiculos(descricao({ modelo: "corolla", cor: "preto" }), ESTOQUE).veiculos).toEqual([]);
    expect(encontrarVeiculos(descricao({ placa: "ZZZ9Z99", cor: "preto" }), ESTOQUE).veiculos).toEqual([]);
    const semNada = localizar(pedido({}), ESTOQUE);
    expect("resposta" in semNada && semNada.resposta).toMatchObject({ tipo: "mensagem" });
  });
});

describe("preço: tabela × anúncio", () => {
  it("sem dizer qual preço, pergunta; a opção já leva veículo e alvo", () => {
    const resposta = proporAlteracao(pedido({ campo: "preco", valor: 40990 }), ONIX_30, ctx);
    expect(resposta.tipo).toBe("escolher");
    if (resposta.tipo !== "escolher") return;
    expect(resposta.opcoes.map((opcao) => opcao.pedido.alvoPreco)).toEqual(["ambos", "tabela", "anuncio"]);
    expect(resposta.opcoes[0].pedido.carroId).toBe(ONIX_30.id);
  });

  it("os dois: duas linhas de → para e uma ação que o servidor aceita", () => {
    const resposta = proporAlteracao(pedido({ campo: "preco", valor: 40990, alvoPreco: "ambos" }), ONIX_30, ctx);
    expect(resposta.tipo === "proposta" && resposta.linhas.length).toBe(2);
    if (resposta.tipo !== "proposta") return;
    expect(acaoSchema.parse(resposta.acao)).toMatchObject({ tipo: "preco", alvo: "ambos", para: 40990, de: { tabela: 42990, anuncio: 42990 } });
    expect(resposta.avisos).toEqual([]);
  });

  it("só a tabela: avisa que o anúncio vira pendência; mudança grande ganha aviso", () => {
    const resposta = proporAlteracao(pedido({ campo: "preco", valor: 20000, alvoPreco: "tabela" }), ONIX_30, ctx);
    expect(resposta.tipo === "proposta" && resposta.avisos.join(" ")).toMatch(/cai 53%.*vira pendência/);
  });

  it("sem anúncio cadastrado não pergunta: é a tabela", () => {
    const resposta = proporAlteracao(pedido({ campo: "preco", valor: 95000 }), TCROSS, ctx);
    expect(resposta.tipo === "proposta" && resposta.acao).toMatchObject({ tipo: "preco", alvo: "tabela" });
  });

  it("sem valor final, valor absurdo ou nada a mudar: só conversa", () => {
    for (const valor of [null, 40, 42990]) {
      const alvoPreco = valor === 42990 ? ("ambos" as const) : null;
      expect(proporAlteracao(pedido({ campo: "preco", valor, alvoPreco }), ONIX_30, ctx).tipo).toBe("mensagem");
    }
  });
});

describe("outros dados e cargos", () => {
  it("local só entre os cadastrados; KM menor ganha aviso", () => {
    expect(proporAlteracao(pedido({ campo: "local", valor: "galpao" }), ONIX_30, ctx)).toMatchObject({ tipo: "proposta", acao: { para: "Galpão" } });
    expect(proporAlteracao(pedido({ campo: "local", valor: "Marte" }), ONIX_30, ctx).tipo).toBe("mensagem");
    const km = proporAlteracao(pedido({ campo: "km", valor: 3000 }), ONIX_30, ctx);
    expect(km.tipo === "proposta" && km.avisos[0]).toContain("MENOR");
  });

  it("vendedor não altera veículo (IPVA pago sim, como já fazia na venda)", () => {
    expect(cargoPermite(pedido({ campo: "preco" }), "VENDEDOR")).toBe(false);
    expect(cargoPermite(pedido({ campo: "preco" }), "SECRETARIO")).toBe(true);
    expect(cargoPermite(pedido({ campo: "ipva_pago" }), "VENDEDOR")).toBe(true);
  });
});

describe("pendências", () => {
  it("confirmar o preço leva o anúncio para o preço de tabela", () => {
    const resposta = proporPendenciaPreco({ ...ONIX_30, preco: 40990 }, "já troquei");
    expect(resposta.tipo === "proposta" && resposta.acao).toMatchObject({ tipo: "pendencia_preco", anuncioId: ONIX_30.anuncio?.id, para: 40990 });
  });

  it("diz que é pendência e leva o contexto do preço divergente", () => {
    const contextos = [{ onde: "Tabela" as const, texto: "zap robertinho", autor: "Ana", quando: "2026-12-01T12:00:00Z" }];
    const resposta = proporPendenciaPreco({ ...ONIX_30, preco: 40990 }, "", contextos);
    expect(resposta).toMatchObject({ tipo: "proposta", confirmar: "Confirmar pendência", contextos, texto: expect.stringContaining("PENDÊNCIA") });
  });

  it("contexto: só o do valor que está valendo, o mais novo e escrito por gente", () => {
    const linha = (dados: Partial<LinhaContexto>): LinhaContexto => ({
      table_name: "carros",
      row_id: ONIX_30.id,
      new_value: 42990,
      context: "promoção",
      created_at: "2026-12-01T12:00:00Z",
      autor: { nome: "Ana" },
      ...dados
    });
    const contextos = contextosDoVeiculo(ONIX_30, [
      linha({}),
      linha({ context: "zap robertinho", created_at: "2026-12-02T12:00:00Z" }),
      linha({ context: "valor antigo", new_value: 45990, created_at: "2026-12-02T13:00:00Z" }),
      linha({ context: ".", created_at: "2026-12-02T14:00:00Z" }),
      linha({ row_id: ONIX_80.id, context: "outro carro", created_at: "2026-12-02T13:00:00Z" }),
      linha({ table_name: "anuncios", row_id: uuid(91), context: "Pendência confirmada: anúncio atualizado para o preço de tabela" })
    ]);
    expect(contextos).toEqual([{ onde: "Tabela", texto: "zap robertinho", autor: "Ana", quando: "2026-12-02T12:00:00Z" }]);
    expect(contextosDoVeiculo(TCROSS, [])).toEqual([]);
  });

  it("desfazer nunca aceita valor vindo da tela", () => {
    const pedidoDeDesfazer = desfazerSchema.parse({ tipo: "pendencia_preco", carroId: ONIX_30.id, anuncioId: uuid(91), para: 1 });
    expect(pedidoDeDesfazer).not.toHaveProperty("para");
    expect(desfazerSchema.safeParse({ tipo: "preco", carroId: ONIX_30.id, para: 1 }).success).toBe(false);
  });

  it("registro de envelope exige o item e onde está", () => {
    expect(proporRegistroEnvelope(pedido({ acao: "registrar_envelope", itemEnvelope: "envelope" }), ONIX_30, "Guardado").tipo).toBe("mensagem");
    const completo = proporRegistroEnvelope(pedido({ acao: "registrar_envelope", itemEnvelope: "envelope", observacao: "com o despachante" }), ONIX_30, "Guardado");
    expect(completo.tipo === "proposta" && acaoSchema.safeParse(completo.acao).success).toBe(true);
  });

  it("o lembrete resume o que falta", () => {
    expect(textoPendencias({ precos: [], fotos: [], envelopes: [] })).toBe("Nenhuma pendência.");
    expect(textoPendencias({ precos: [], fotos: [{ veiculo: { carroId: "x", placa: "", titulo: "", detalhe: "" } }], envelopes: [] })).toBe("Pendente: 1 veículo sem fotos.");
  });
});

describe("texto → pedido", () => {
  const itemSaida = {
    placas: [] as string[],
    modelo: "onix" as string | null,
    cor: "preto" as string | null,
    ano: null,
    km_atual: 30000 as number | null,
    preco_atual: null,
    todos: false,
    campo: "preco" as "preco" | "local" | null,
    valor_numero: 40990 as number | null,
    valor_texto: null as string | null,
    valor_sim_nao: null,
    alvo_preco: null
  };
  const saida = {
    acao: "alterar" as const,
    itens: [itemSaida],
    pendencia: null,
    item_envelope: null,
    documento: null,
    observacao: null
  };

  it("vira pedido válido, e a placa escrita no texto vence a da IA", () => {
    expect(pedidoDaSaida(saida, "altere o ônix preto 30km para 40.990")).toMatchObject({ acao: "alterar", campo: "preco", valor: 40990, alvoPreco: null });
    expect(pedidoDaSaida({ ...saida, itens: [{ ...itemSaida, placas: ["XXX0000"] }] }, "tabela do ABC1D23 para 40.990")?.veiculo.placa).toBe("ABC1D23");
  });

  it("desconhecido e número inválido não passam", () => {
    expect(pedidoDaSaida({ ...saida, acao: "desconhecido" }, "apague tudo")).toBeNull();
    const envelope = { ...saida, acao: "registrar_envelope" as const, item_envelope: "envelope" as const, observacao: "Galpão" };
    expect(pedidoDaSaida(envelope, "o HB20 foi para o Galpão")).toBeNull();
    expect(pedidoDaSaida(envelope, "o envelope do HB20 foi para o Galpão")).toMatchObject({ acao: "registrar_envelope" });
    expect(pedidoDaSaida({ ...saida, itens: [{ ...itemSaida, km_atual: -5 }] }, "x")).toBeNull();
  });

  it("vários: cada placa do texto vira um item; placa inventada pela IA derruba o pedido", () => {
    const local = { ...itemSaida, modelo: null, cor: null, km_atual: null, campo: "local" as const, valor_numero: null, valor_texto: "Galpão" };
    const lote = pedidoDaSaida({ ...saida, itens: [{ ...local, placas: ["ABC1D23"] }] }, "ABC1D23 e DEF4G56 foram para o Galpão");
    expect(lote).toMatchObject({ acao: "varios", campo: null });
    expect(lote?.itens.map((item) => [item.veiculo.placa, item.campo, item.valor])).toEqual([
      ["ABC1D23", "local", "Galpão"],
      ["DEF4G56", "local", "Galpão"]
    ]);

    const dois = [{ ...local, placas: ["ABC1D23"] }, { ...local, placas: ["DEF4G56"], valor_texto: "Loja 1" }];
    expect(pedidoDaSaida({ ...saida, itens: dois }, "ABC1D23 no Galpão e DEF4G56 na Loja 1")?.itens).toHaveLength(2);
    expect(pedidoDaSaida({ ...saida, itens: dois }, "ABC1D23 no Galpão e DEF4G57 na Loja 1")).toBeNull();
    expect(pedidoDaSaida({ ...saida, itens: [{ ...local, modelo: "gol", todos: true }] }, "todos os gols no Galpão")).toMatchObject({
      acao: "varios",
      itens: [{ todos: true, veiculo: { modelo: "gol" } }]
    });
  });

  it("vários que não são alteração não viram lote", () => {
    expect(pedidoDaSaida({ ...saida, acao: "documentos", itens: [itemSaida, { ...itemSaida, modelo: "gol" }] }, "fotos do onix e do gol")).toMatchObject({ acao: "varios", itens: [] });
    expect(pedidoDaSaida({ ...saida, acao: "varios" }, "altere o onix e mande o crlv do gol")).toMatchObject({ acao: "varios", itens: [] });
  });

  it("documento: a IA só diz qual; com a placa, nem passa pela IA", () => {
    const documento = { ...saida, acao: "documentos" as const, itens: [{ ...itemSaida, campo: null, valor_numero: null }] };
    expect(pedidoDaSaida({ ...documento, documento: "pericia" }, "me manda o laudo do onix preto")).toMatchObject({ acao: "documentos", documento: "pericia" });
    expect(pedidoDaSaida(documento, "documentos do onix preto")).toMatchObject({ documento: "todos" });
    expect(pedidoDaSaida({ ...saida, documento: "crlv" }, "altere")).toMatchObject({ acao: "alterar", documento: null });
    expect(interpretarPorRegra("CRLV ABC1D23")).toMatchObject({ acao: "documentos", documento: "crlv", veiculo: { placa: "ABC1D23" } });
  });

  it.each([
    ["documentos ABC1D23", "todos"],
    ["me manda o laudo do ABC-1D23", "pericia"],
    ["nota ABC1D23", "nota_entrada"],
    ["nota de saída ABC1D23", "nota_saida"],
    ["fotos ABC1D23", "fotos"]
  ])("%s → %s, sem IA", (texto, documento) => {
    expect(documentoPorRegra(texto)).toEqual({ documento, placa: "ABC1D23" });
  });

  it.each(["já tirei as fotos do ABC1D23", "crlv do onix preto", "altere o ABC1D23 para 40.990", "fotos prontas ABC1D23"])("%s não é pedido de documento por regra", (texto) => {
    expect(documentoPorRegra(texto)).toBeNull();
  });

  it("app aberto na versão anterior não manda `documento`", () => {
    const antigo: Partial<Pedido> = pedido({ acao: "pendencias" });
    delete antigo.documento;
    expect(pedidoSchema.parse(antigo).documento).toBeNull();
  });

  it("o trivial não gasta IA e há um freio por pessoa", () => {
    expect(interpretarPorRegra("Pendências?")?.acao).toBe("pendencias");
    expect(interpretarPorRegra("oi")?.acao).toBe("ajuda");
    expect(interpretarPorRegra("altere o onix")).toBeNull();
    const usos = Array.from({ length: 16 }, () => dentroDoLimite("pessoa-teste", 1_000));
    expect(usos.filter(Boolean)).toHaveLength(15);
    expect(dentroDoLimite("pessoa-teste", 62_000)).toBe(true);
  });
});
