import { describe, expect, it } from "vitest";
import { PEDIDO_VAZIO } from "@/lib/domain/assistente/interpretar";
import { aplicarNaCopia, montarLote } from "@/lib/domain/assistente/lote";
import { lerProposta, rotuloDosItens } from "@/lib/domain/assistente/revisoes";
import { MAX_LOTE, pedidoSchema, type ItemPedido, type Pedido } from "@/lib/domain/assistente/tipos";
import type { VeiculoAssistente } from "@/lib/domain/assistente/veiculos";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function carro(n: number, dados: Partial<VeiculoAssistente> = {}): VeiculoAssistente {
  return {
    id: uuid(n),
    placa: `ABC1D${String(n).padStart(2, "0")}`,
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

const ESTOQUE = [carro(1), carro(2, { cor: "BRANCO" }), carro(3, { modelo: "GOL 1.6", cor: "PRATA", anuncio: null })];
const ctx = { locais: ["Loja 1", "Galpão"], anoAtual: 2026 };

function item(dados: Partial<Omit<ItemPedido, "veiculo">> & { veiculo?: Partial<Pedido["veiculo"]> }): ItemPedido {
  return { carroId: null, todos: false, campo: "local", valor: "Galpão", alvoPreco: null, ...dados, veiculo: { ...PEDIDO_VAZIO.veiculo, ...dados.veiculo } };
}

const lote = (...itens: ItemPedido[]): Pedido => ({ ...PEDIDO_VAZIO, acao: "varios", itens, texto: "vários" });

describe("montarLote", () => {
  it("cada veículo com o seu de → para, pelas mesmas regras de um só", () => {
    const resposta = montarLote(lote(item({ veiculo: { placa: "ABC1D01" } }), item({ veiculo: { modelo: "gol" } })), ESTOQUE, ctx);
    if (resposta.tipo !== "lote") throw new Error("esperava lote");
    expect(resposta.itens.map((proposta) => [proposta.veiculo.placa, proposta.linhas[0].de, proposta.linhas[0].para])).toEqual([
      ["ABC1D01", "Loja 1", "Galpão"],
      ["ABC1D03", "Loja 1", "Galpão"]
    ]);
  });

  it("o que não dá para achar ou mudar vira aviso e não derruba o resto", () => {
    const resposta = montarLote(
      lote(item({ veiculo: { placa: "ABC1D01" } }), item({ veiculo: { modelo: "gol" } }), item({ veiculo: { placa: "ZZZ9Z99" } }), item({ veiculo: { placa: "ABC1D02" }, valor: "Loja 1" })),
      ESTOQUE,
      ctx
    );
    if (resposta.tipo !== "lote") throw new Error("esperava lote");
    expect(resposta.itens).toHaveLength(2);
    expect(resposta.avisos).toEqual(["Não achei “ZZZ9Z99” no estoque.", "Nada a mudar: o local do ABC1D02 já está assim."]);
  });

  it("na dúvida pergunta qual; “todos” pega cada um que bate", () => {
    const duvida = montarLote(lote(item({ veiculo: { modelo: "onix" } }), item({ veiculo: { modelo: "gol" } })), ESTOQUE, ctx);
    if (duvida.tipo !== "escolher") throw new Error("esperava pergunta");
    expect(duvida.opcoes.map((opcao) => opcao.label)).toEqual(["ABC1D01 · ONIX 1.0 LT", "ABC1D02 · ONIX 1.0 LT", "Todos os 2"]);
    expect(duvida.opcoes.every((opcao) => pedidoSchema.safeParse(opcao.pedido).success)).toBe(true);

    const umSo = montarLote(duvida.opcoes[0].pedido, ESTOQUE, ctx);
    expect(umSo.tipo === "lote" && umSo.itens.map((proposta) => proposta.veiculo.placa)).toEqual(["ABC1D01", "ABC1D03"]);
    const todos = montarLote(duvida.opcoes[2].pedido, ESTOQUE, ctx);
    expect(todos.tipo === "lote" && todos.itens).toHaveLength(3);
  });

  it("“todos” sem descrição, sem achar ou acima do limite não muda nada", () => {
    expect(montarLote(lote(item({ todos: true })), ESTOQUE, ctx)).toMatchObject({ tipo: "mensagem", texto: expect.stringContaining("De quais veículos") });
    expect(montarLote(lote(item({ todos: true, veiculo: { modelo: "ferrari" } })), ESTOQUE, ctx)).toMatchObject({ tipo: "mensagem", texto: expect.stringContaining("Não achei") });
    const cheio = Array.from({ length: MAX_LOTE + 1 }, (_, indice) => carro(indice + 1));
    expect(montarLote(lote(item({ todos: true, veiculo: { modelo: "onix" } })), cheio, ctx)).toMatchObject({ tipo: "mensagem", texto: expect.stringContaining(`até ${MAX_LOTE}`) });
  });

  it("preço: pergunta tabela × anúncio uma vez para o lote; sem anúncio vale a tabela", () => {
    const pedido = lote(
      item({ veiculo: { placa: "ABC1D01" }, campo: "preco", valor: 40990 }),
      item({ veiculo: { modelo: "gol" }, campo: "preco", valor: 41990 })
    );
    const pergunta = montarLote(pedido, ESTOQUE, ctx);
    if (pergunta.tipo !== "escolher") throw new Error("esperava pergunta");
    expect(pergunta.opcoes).toHaveLength(3);
    const resposta = montarLote(pergunta.opcoes[0].pedido, ESTOQUE, ctx);
    if (resposta.tipo !== "lote") throw new Error("esperava lote");
    expect(resposta.itens.map((proposta) => proposta.acao)).toMatchObject([
      { tipo: "preco", alvo: "ambos", para: 40990 },
      { tipo: "preco", alvo: "tabela", para: 41990 }
    ]);
  });

  it("duas mudanças no mesmo veículo partem uma da outra; sobrou uma só = proposta comum", () => {
    const mesmo = { carroId: uuid(1) };
    const resposta = montarLote(
      lote(item({ ...mesmo, campo: "preco", valor: 41000, alvoPreco: "tabela" }), item({ ...mesmo, campo: "preco", valor: 41500, alvoPreco: "anuncio" })),
      ESTOQUE,
      ctx
    );
    if (resposta.tipo !== "lote") throw new Error("esperava lote");
    expect(resposta.texto).toContain("mesmo veículo");
    expect(resposta.itens[1].acao).toMatchObject({ de: { tabela: 41000, anuncio: 42990 } });

    const uma = montarLote(lote(item({ veiculo: { placa: "ABC1D01" } }), item({ veiculo: { placa: "ABC1D01" } })), ESTOQUE, ctx);
    expect(uma.tipo).toBe("proposta");
  });

  it("a cópia só muda o que a ação muda", () => {
    const base = carro(1);
    expect(aplicarNaCopia(base, { tipo: "preco", carroId: base.id, motivo: "", alvo: "anuncio", para: 1, de: { tabela: 2, anuncio: 3 } })).toEqual({ ...base, anuncio: { id: uuid(91), valor: 1 } });
    expect(aplicarNaCopia(base, { tipo: "manual", carroId: base.id, motivo: "", para: true, de: null })).toEqual({ ...base, manual: true });
  });
});

describe("pedido guardado para o administrador", () => {
  const guardado = (n: number) => ({
    veiculo: { carroId: uuid(n), placa: `ABC1D0${n}`, titulo: "ONIX", detalhe: "" },
    linhas: [{ rotulo: "KM", de: "1 km", para: "2 km" }],
    acao: { tipo: "km" as const, carroId: uuid(n), motivo: "", para: 2, de: 1 }
  });

  it("lê o lote e o formato antigo (um veículo); o resto não vira ação", () => {
    expect(lerProposta({ itens: [guardado(1), guardado(2)] })).toHaveLength(2);
    expect(lerProposta({ tipo: "proposta", ...guardado(1) })).toEqual([guardado(1)]);
    expect(lerProposta({ itens: [] })).toEqual([]);
    expect(lerProposta({ itens: [{ ...guardado(1), acao: { tipo: "apagar" } }] })).toEqual([]);
    expect(lerProposta(null)).toEqual([]);
  });

  it("rótulo: a placa, ou quantos veículos", () => {
    expect(rotuloDosItens([guardado(1), guardado(1)])).toBe("ABC1D01");
    expect(rotuloDosItens([guardado(1), guardado(2)])).toBe("2 veículos");
  });
});
