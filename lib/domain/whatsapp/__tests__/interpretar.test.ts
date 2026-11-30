import { describe, expect, it } from "vitest";
import { extrairPlaca, interpretarPorRegra } from "@/lib/domain/whatsapp/interpretar";
import { canonizarNumeroWhatsapp, formatarNumeroWhatsapp } from "@/lib/domain/whatsapp/numero";

describe("interpretarPorRegra", () => {
  it.each([
    ["CRLV ABC1D23", { acao: "crlv", placa: "ABC1D23", termo: null }],
    ["manda o documento do abc-1234 por favor", { acao: "crlv", placa: "ABC1234", termo: null }],
    ["Perícia ABC 1D23", { acao: "pericia", placa: "ABC1D23", termo: null }],
    ["laudo cautelar do XYZ9A88", { acao: "pericia", placa: "XYZ9A88", termo: null }],
    ["nota ABC1D23", { acao: "nota", placa: "ABC1D23", termo: null }],
    ["nota de saída do ABC1D23", { acao: "nota", placa: "ABC1D23", termo: "saida" }],
    ["fotos abc1d23", { acao: "fotos", placa: "ABC1D23", termo: null }],
    ["estoque", { acao: "estoque", placa: null, termo: null }],
    ["manda o estoque vitrine", { acao: "estoque", placa: null, termo: "vitrine" }],
    ["oi", { acao: "ajuda", placa: null, termo: null }],
    ["Bom dia!", { acao: "ajuda", placa: null, termo: null }]
  ])("%s", (texto, esperado) => {
    expect(interpretarPorRegra(texto)).toEqual(esperado);
  });

  it("palavra específica vence 'documento' genérico", () => {
    expect(interpretarPorRegra("documento da nota ABC1D23")?.acao).toBe("nota");
  });

  it("pedido com duas ações ou nenhuma vai para a LLM (null)", () => {
    expect(interpretarPorRegra("crlv e fotos do ABC1D23")).toBeNull();
    expect(interpretarPorRegra("quanto custa o onix prata?")).toBeNull();
  });

  it("ação de documento sem placa mantém placa null (o serviço pergunta)", () => {
    expect(interpretarPorRegra("me manda o crlv")).toEqual({ acao: "crlv", placa: null, termo: null });
  });
});

describe("extrairPlaca", () => {
  it("só aceita placa válida", () => {
    expect(extrairPlaca("placa ABC12345")).toBeNull();
    expect(extrairPlaca("é a BRA2E19 ou a outra")).toBe("BRA2E19");
  });
});

describe("canonizarNumeroWhatsapp", () => {
  it.each([
    ["5511999998888", "5511999998888"],
    // wa_id antigo do Brasil, sem o nono dígito, casa com o cadastro de 9 dígitos.
    ["551199998888", "5511999998888"],
    // Fixo (começa com 2-5) não ganha o 9.
    ["551133334444", "551133334444"],
    // wa_id estrangeiro de 11 dígitos não vira brasileiro.
    ["14155550123", "14155550123"]
  ])("meta: %s -> %s", (entrada, saida) => {
    expect(canonizarNumeroWhatsapp(entrada, "meta")).toBe(saida);
  });

  it.each([
    ["+55 (11) 99999-8888", "5511999998888"],
    ["11 99999-8888", "5511999998888"],
    ["(14) 3333-4444", "551433334444"],
    ["+1 415 555 0123", "14155550123"]
  ])("cadastro: %s -> %s", (entrada, saida) => {
    expect(canonizarNumeroWhatsapp(entrada, "cadastro")).toBe(saida);
  });

  it("rejeita lixo", () => {
    expect(canonizarNumeroWhatsapp("abc")).toBeNull();
    expect(canonizarNumeroWhatsapp("123")).toBeNull();
    expect(canonizarNumeroWhatsapp("")).toBeNull();
  });

  it("formata para exibir", () => {
    expect(formatarNumeroWhatsapp("5511999998888")).toBe("+55 (11) 99999-8888");
    expect(formatarNumeroWhatsapp("14155550123")).toBe("+14155550123");
    expect(formatarNumeroWhatsapp(null)).toBe("");
  });
});
