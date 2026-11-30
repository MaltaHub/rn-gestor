import { describe, expect, it } from "vitest";
import { escolherTemplate, type TemplateImpressao } from "@/lib/domain/print-server/estoque-pdf";

const template = (title: string): TemplateImpressao => ({ id: title, title, config: {} as TemplateImpressao["config"], anchor_filter: null });
const TEMPLATES = [template("ESTOQUE"), template("VEÍCULOS SEM PREÇOS")];

describe("escolherTemplate (estoque pelo WhatsApp)", () => {
  it("sem termo: o template chamado ESTOQUE", () => {
    expect(escolherTemplate(TEMPLATES, null)?.title).toBe("ESTOQUE");
  });

  it("sem termo e sem um chamado estoque: só se houver um único", () => {
    expect(escolherTemplate([template("VITRINE")], null)?.title).toBe("VITRINE");
    expect(escolherTemplate([template("VITRINE"), template("PÁTIO")], null)).toBeNull();
  });

  it("termo casa sem acento e por parte do nome", () => {
    expect(escolherTemplate(TEMPLATES, "sem precos")?.title).toBe("VEÍCULOS SEM PREÇOS");
    expect(escolherTemplate(TEMPLATES, "VEICULOS SEM PREÇOS")?.title).toBe("VEÍCULOS SEM PREÇOS");
  });

  it("termo que não casa (ou casa com vários) = null, e o bot lista as opções", () => {
    expect(escolherTemplate(TEMPLATES, "vitrine")).toBeNull();
    expect(escolherTemplate([template("PÁTIO 1"), template("PÁTIO 2")], "patio")).toBeNull();
    expect(escolherTemplate([], null)).toBeNull();
  });
});
