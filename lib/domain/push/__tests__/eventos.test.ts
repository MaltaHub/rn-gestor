import { describe, expect, it } from "vitest";
import { classificarEventoPush, mensagemPush, type CarroPushDepois, type CarroPushEstado } from "@/lib/domain/push/eventos";

const vitrine: CarroPushEstado = { estado_venda: "DISPONÍVEL", em_estoque: true, proposito: "VENDA", preco_original: 98900 };
const carro: CarroPushDepois = { ...vitrine, id: "c-1", placa: "TDV2E99", modelo: "CRETA 1.6", ano_fab: 2021, ano_mod: 2022 };

describe("classificarEventoPush", () => {
  it("carro cadastrado direto na vitrine é novo", () => {
    expect(classificarEventoPush(null, vitrine)).toBe("novo");
    expect(classificarEventoPush(null, { ...vitrine, estado_venda: "NOVO" })).toBe("novo");
  });

  it("entrar na vitrine vindo de fora dela é novo (estoque, propósito ou estado)", () => {
    expect(classificarEventoPush({ ...vitrine, em_estoque: false }, vitrine)).toBe("novo");
    expect(classificarEventoPush({ ...vitrine, proposito: "REPASSE" }, vitrine)).toBe("novo");
    expect(classificarEventoPush({ ...vitrine, estado_venda: "ATENCAO" }, vitrine)).toBe("novo");
  });

  it("reserva ou venda desfeita não é carro novo", () => {
    expect(classificarEventoPush({ ...vitrine, estado_venda: "RESERVADO" }, vitrine)).toBeNull();
    expect(classificarEventoPush({ ...vitrine, estado_venda: "VENDIDO" }, vitrine)).toBeNull();
  });

  it("preço mudou na vitrine", () => {
    expect(classificarEventoPush(vitrine, { ...vitrine, preco_original: 95500 })).toBe("preco");
  });

  it("primeiro preço ou preço apagado não notifica; fora da vitrine nada notifica", () => {
    expect(classificarEventoPush({ ...vitrine, preco_original: null }, vitrine)).toBeNull();
    expect(classificarEventoPush(vitrine, { ...vitrine, preco_original: null })).toBeNull();
    expect(classificarEventoPush(vitrine, { ...vitrine, estado_venda: "RESERVADO", preco_original: 1 })).toBeNull();
    expect(classificarEventoPush(null, { ...vitrine, proposito: "REPASSE" })).toBeNull();
    expect(classificarEventoPush(vitrine, vitrine)).toBeNull();
  });
});

describe("mensagemPush", () => {
  it("novo: modelo e anos no título, placa e preço no corpo, abre a ficha", () => {
    const msg = mensagemPush("novo", carro, null);
    expect(msg.title).toBe("Novo no estoque: CRETA 1.6 2021/2022");
    expect(msg.body).toMatch(/^TDV2E99 · R\$\s98\.900,00$/);
    expect(msg.url).toBe("/vendedor/veiculo/c-1");
    expect(msg.tag).toBe("carro-c-1");
  });

  it("preço: de → por", () => {
    const msg = mensagemPush("preco", { ...carro, preco_original: 95500 }, 98900);
    expect(msg.title).toBe("Preço alterado: CRETA 1.6 2021/2022");
    expect(msg.body).toMatch(/^TDV2E99 · de R\$\s98\.900,00 por R\$\s95\.500,00$/);
  });
});
