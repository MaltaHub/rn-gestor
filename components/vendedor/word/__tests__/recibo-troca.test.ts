// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { renderDocumentHTML } from "@/components/vendedor/word/print-document";
import { escolhaAutomatica, opcoesDaCategoria } from "@/components/vendedor/word/opcoes-modelo";
import { amostrasVenda } from "@/lib/domain/venda-documentos/amostras";
import { modeloDaCategoria } from "@/lib/domain/venda-documentos/modelos";
import type { DocumentoTemplateRow } from "@/lib/domain/db";

const n = (html: string) => html.replace(/ |&nbsp;/g, " ");
const [aVista, , comTroca] = amostrasVenda(new Date(2026, 5, 9));
const recibo = modeloDaCategoria("recibo_venda")!;
const procuracao = modeloDaCategoria("procuracao_transferencia")!;
const html = (conteudo: unknown, contexto: typeof aVista.contexto) => n(renderDocumentHTML(conteudo as JSONContent, contexto));

describe("um recibo para toda venda", () => {
  it("sem troca: título simples e nada do veículo recebido", () => {
    const texto = html(recibo.conteudo, aVista.contexto);
    expect(texto).toMatch(/recibo de venda/i);
    expect(texto).not.toMatch(/com troca/i);
    expect(texto).not.toContain("VEÍCULO RECEBIDO NA TROCA");
  });

  it("com troca: muda o título e mostra o veículo recebido com o valor e a declaração", () => {
    const texto = html(recibo.conteudo, comTroca.contexto);
    expect(texto).toMatch(/recibo de venda com troca/i);
    expect(texto).toContain("VEÍCULO RECEBIDO NA TROCA");
    expect(texto).toContain("GOL 1.0");
    expect(texto).toContain("XYZ9A87");
    expect(texto).toContain("2014/2015");
    expect(texto).toContain("9BWAA05U0FP000001");
    expect(texto).toContain("R$ 20.000,00 (VINTE MIL REAIS)");
    expect(texto).toContain("livre de ônus");
  });

  it("os débitos do veículo da troca saem com o valor; sem débito o trecho some", () => {
    const texto = html(recibo.conteudo, comTroca.contexto);
    expect(texto).toContain("DÉBITOS DO VEÍCULO DA TROCA");
    expect(texto).toContain("2 MULTAS DE TRÂNSITO — R$ 390,50");
    expect(texto).toMatch(/DÉBITOS: .*IPVA 2026 EM ABERTO.* — R\$ 1\.850,00/);

    const semDebito = {
      ...comTroca.contexto,
      entradas: (comTroca.contexto.entradas ?? []).map((entrada) => ({ ...entrada, debitos: null, debitosValor: null }))
    };
    expect(html(recibo.conteudo, semDebito)).not.toContain("DÉBITOS DO VEÍCULO DA TROCA");
  });

  it("a procuração com troca traz também o veículo recebido; sem troca, só o vendido", () => {
    expect(html(procuracao.conteudo, comTroca.contexto)).toContain("PODERES (VEÍCULO DA TROCA)");
    expect(html(procuracao.conteudo, comTroca.contexto)).toContain("XYZ9A87");
    expect(html(procuracao.conteudo, aVista.contexto)).not.toContain("PODERES (VEÍCULO DA TROCA)");
  });
});

const tpl = (id: string, titulo: string, conteudo: unknown = { type: "doc", content: [] }, updatedAt = "2026-06-01"): DocumentoTemplateRow =>
  ({ id, titulo, categoria: "recibo_venda", is_active: true, descricao: null, conteudo, updated_at: updatedAt } as unknown as DocumentoTemplateRow);
const copia = (id: string, updatedAt?: string) =>
  tpl(id, "Meu recibo", { type: "doc", attrs: { modeloBase: "modelo:recibo_venda" }, content: [] }, updatedAt);

describe("modelo escolhido sozinho (é o que Baixar usa)", () => {
  it("sem template da loja: o modelo do sistema", () => {
    expect(escolhaAutomatica(opcoesDaCategoria("recibo_venda", [])).key).toBe("modelo:recibo_venda");
  });

  it("template de caso específico não serve a qualquer venda: fica só na escolha à mão", () => {
    const opcoes = opcoesDaCategoria("recibo_venda", [tpl("t-1", "Recibo de Venda (Financiado Com Entrada e IPVA Pago)")]);
    expect(opcoes.map((opcao) => opcao.key)).toEqual(["t-1", "modelo:recibo_venda"]);
    expect(escolhaAutomatica(opcoes).key).toBe("modelo:recibo_venda");
  });

  it("template da loja que se ajusta à venda ganha do modelo do sistema", () => {
    const dinamico = tpl("t-2", "Recibo da loja", { type: "doc", content: [{ type: "paragraph", content: [{ type: "variable", attrs: { token: "pagamento" } }] }] });
    expect(escolhaAutomatica(opcoesDaCategoria("recibo_venda", [dinamico])).key).toBe("t-2");
  });

  it("cópia personalizada substitui o modelo do sistema; com duas, vale a mais recente", () => {
    const opcoes = opcoesDaCategoria("recibo_venda", [copia("velha", "2026-01-01"), tpl("t-1", "Financiado"), copia("nova", "2026-09-01")]);
    expect(opcoes.map((opcao) => opcao.key)).not.toContain("modelo:recibo_venda");
    expect(escolhaAutomatica(opcoes).key).toBe("nova");
  });

  it("'Outro' não tem modelo: começa em branco", () => {
    expect(escolhaAutomatica(opcoesDaCategoria("outro", [])).key).toBe("em-branco");
  });
});
