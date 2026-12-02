import { describe, expect, it } from "vitest";
import { inicioDoCargo, papelEfetivo, ROLE_ORDER } from "@/lib/domain/access";

describe("papelEfetivo", () => {
  it("o administrador testa qualquer cargo e volta sem o cookie", () => {
    for (const cargo of ROLE_ORDER) expect(papelEfetivo("ADMINISTRADOR", cargo)).toBe(cargo);
    expect(papelEfetivo("ADMINISTRADOR", null)).toBe("ADMINISTRADOR");
    expect(papelEfetivo("ADMINISTRADOR", "ROOT")).toBe("ADMINISTRADOR");
  });

  it("ninguém mais muda de cargo pelo cookie", () => {
    for (const real of ["VENDEDOR", "SECRETARIO", "GERENTE"] as const) {
      for (const cargo of ROLE_ORDER) expect(papelEfetivo(real, cargo)).toBe(real);
    }
  });
});

describe("inicioDoCargo", () => {
  it("vendedor e gerente não vão para a raiz", () => {
    expect(inicioDoCargo("VENDEDOR")).toBe("/vendedor");
    expect(inicioDoCargo("GERENTE")).toBe("/vendedor/gerente");
    expect(inicioDoCargo("ADMINISTRADOR")).toBe("/");
  });
});
