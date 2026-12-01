import { describe, expect, it } from "vitest";
import { fraseDoMovimento, paraMovimento, TABELAS_DO_TIPO, type EntradaAuditoria } from "@/lib/domain/gerente/movimentos";
import { TIPOS_MOVIMENTO } from "@/lib/domain/gerente/types";

function entrada(table: string, action: string, changes: Array<[string, unknown, unknown]>): EntradaAuditoria {
  return {
    id: "1",
    at: "2026-12-01T12:00:00Z",
    action,
    table,
    tableLabel: table,
    placa: "ABC1D23",
    carroId: "c1",
    author: { name: "Ana", system: false },
    details: null,
    changes: changes.map(([field, before, after]) => ({ field, before, after, label: field }))
  };
}

const dinheiro = (texto: string) => texto.replace(/\s/g, " ");

describe("fraseDoMovimento", () => {
  it("carro novo entra no estoque com o preço", () => {
    const frase = fraseDoMovimento(entrada("carros", "INSERT", [["preco_original", undefined, 52_900], ["placa", undefined, "ABC1D23"]]));
    expect(frase.titulo).toBe("Entrou no estoque");
    expect(dinheiro(frase.detalhe ?? "")).toBe("Preço R$ 52.900");
    expect(frase.tom).toBe("entrada");
  });

  it("preço que baixa diz que baixou, e cita o resto que mudou", () => {
    const frase = fraseDoMovimento(entrada("carros", "UPDATE", [["preco_original", 60_000, 57_500], ["hodometro", 10, 20]]));
    expect(frase.titulo).toBe("Preço baixou");
    expect(dinheiro(frase.detalhe ?? "")).toBe("R$ 60.000 → R$ 57.500 · hodometro: 10 → 20");
    expect(frase.tom).toBe("preco");
  });

  it("ciclo da venda: reserva, conclusão, entrega e cancelamento", () => {
    expect(fraseDoMovimento(entrada("vendas", "INSERT", [["estado_venda", undefined, "aberta"], ["comprador_nome", undefined, "JOÃO"]])).titulo).toBe("Reserva aberta");
    expect(fraseDoMovimento(entrada("vendas", "UPDATE", [["estado_venda", "aberta", "concluida"]])).titulo).toBe("Venda concluída");
    expect(fraseDoMovimento(entrada("vendas", "UPDATE", [["estagio", "aberto", "fechado"]])).titulo).toBe("Veículo entregue");
    const cancelada = fraseDoMovimento(entrada("vendas", "UPDATE", [["estado_venda", "aberta", "cancelada"]]));
    expect(cancelada).toMatchObject({ titulo: "Venda cancelada", tom: "alerta" });
  });

  it("CRLV mostra de onde para onde foi", () => {
    const frase = fraseDoMovimento(entrada("documentos", "UPDATE", [["estado_transferencia", "BRANCO", "VIRADO"]]));
    expect(frase).toMatchObject({ titulo: "Situação do CRLV alterada", detalhe: "BRANCO → VIRADO" });
  });

  it("tabela sem regra própria cai na frase genérica", () => {
    expect(fraseDoMovimento(entrada("observacoes", "DELETE", [])).titulo).toBe("observacoes: registro removido");
  });
});

describe("paraMovimento", () => {
  it("leva placa, autor e motivo", () => {
    const movimento = paraMovimento({ ...entrada("carros", "DELETE", []), details: "Duplicado" });
    expect(movimento).toMatchObject({ placa: "ABC1D23", carroId: "c1", autor: "Ana", sistema: false, motivo: "Duplicado", tom: "alerta" });
  });
});

describe("TABELAS_DO_TIPO", () => {
  it("todo tipo tem tabelas e só tabelas auditadas de operação", () => {
    for (const tipo of TIPOS_MOVIMENTO) expect(TABELAS_DO_TIPO[tipo].length).toBeGreaterThan(0);
    expect(TABELAS_DO_TIPO.todos).not.toContain("usuarios_acesso");
  });
});
