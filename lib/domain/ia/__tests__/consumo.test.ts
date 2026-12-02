import { describe, expect, it } from "vitest";
import { custoUsd } from "@/lib/domain/ia/consumo";

describe("custo da IA", () => {
  it("usa o preço por milhão de tokens (entrada 0,10; saída 0,50)", () => {
    expect(custoUsd(1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(custoUsd(1_500, 80)).toBeCloseTo(0.00019);
    expect(custoUsd(0, 0)).toBe(0);
  });
});
