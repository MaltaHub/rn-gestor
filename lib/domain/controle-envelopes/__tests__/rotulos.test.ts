import { describe, expect, it } from "vitest";
import { guardadoLabel, situacaoEnvelope } from "@/lib/domain/controle-envelopes/rotulos";

describe("rotulos do controle de envelopes", () => {
  it("envelope e guardado; os outros itens ficam no envelope", () => {
    expect(["envelope", "chave_reserva", "procuracao"].map(guardadoLabel)).toEqual(["Guardado", "No envelope", "No envelope"]);
  });

  it("a situacao vem da observacao", () => {
    expect(situacaoEnvelope({ item: "envelope", status: "com_usuario", observacao: " Com o despachante " })).toBe("Com o despachante");
    expect(situacaoEnvelope({ item: "envelope", status: "com_usuario", observacao: null })).toBe("Sem observação");
    expect(situacaoEnvelope({ item: "envelope", status: "no_envelope", observacao: null })).toBe("Guardado");
  });
});
