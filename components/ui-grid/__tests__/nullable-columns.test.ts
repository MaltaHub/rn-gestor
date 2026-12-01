import { describe, expect, it } from "vitest";
import { isNullableColumn } from "@/components/ui-grid/core/relations";

// O form só oferece "— vazio —" nas listas de colunas que aceitam NULL no banco.
describe("isNullableColumn", () => {
  it("campos condicionais de documentos podem ficar vazios", () => {
    for (const column of ["responsavel_virado_id", "origem_venda_id", "origem_finalizado_id", "remetente_id", "envelope", "origem", "estado_transferencia"]) {
      expect(isNullableColumn("documentos", column)).toBe(true);
    }
  });

  it("colunas obrigatórias continuam exigindo escolha", () => {
    expect(isNullableColumn("documentos", "carro_id")).toBe(false);
    expect(isNullableColumn("carros", "modelo_id")).toBe(false);
    expect(isNullableColumn("carros", "local")).toBe(false);
    expect(isNullableColumn("vendas", "forma_pagamento")).toBe(false);
  });

  it("sem tabela não há vazio", () => {
    expect(isNullableColumn("", "origem")).toBe(false);
    expect(isNullableColumn(null, "origem")).toBe(false);
  });
});
