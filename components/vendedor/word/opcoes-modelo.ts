import type { JSONContent } from "@tiptap/core";
import type { CategoriaDocumento } from "@/lib/domain/venda-documentos/categorias";
import { modeloDaCategoria } from "@/lib/domain/venda-documentos/modelos";
import type { DocumentoTemplateRow } from "@/lib/domain/db";

/** Uma forma de começar o documento: template da loja ou o modelo do sistema. */
export type OpcaoModelo = {
  key: string;
  titulo: string;
  descricao: string | null;
  origem: "loja" | "sistema";
  templateId: string | null;
  /** Cópia editada do modelo do sistema desta categoria ("Personalizar"). */
  personalizado: boolean;
  /** Serve a qualquer venda da categoria (não é um caso específico de pagamento). */
  dinamico: boolean;
  conteudo: JSONContent;
};

const VAZIO: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

// Categorias em que o texto muda com a forma de pagamento: um template da loja só serve a
// toda venda se ele se ajustar sozinho (cláusula de pagamento ou seção condicional).
const DEPENDE_DO_PAGAMENTO: ReadonlySet<CategoriaDocumento> = new Set(["recibo_sinal", "recibo_venda"]);

/** Template personalizado a partir de um modelo do sistema guarda a origem no próprio JSON. */
export function modeloBaseDe(conteudo: unknown): string | null {
  const attrs = (conteudo as JSONContent | null)?.attrs;
  return typeof attrs?.modeloBase === "string" ? attrs.modeloBase : null;
}

function seAjustaAVenda(node: JSONContent | null | undefined): boolean {
  if (!node) return false;
  if (node.type === "conditionalBlock") return true;
  if (node.type === "variable" && /^pagamento\b/i.test(String(node.attrs?.token ?? ""))) return true;
  return (node.content ?? []).some(seAjustaAVenda);
}

function porAtualizacao(a: DocumentoTemplateRow, b: DocumentoTemplateRow) {
  return String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""));
}

/**
 * Opções de uma categoria: os templates ATIVOS da loja (o mais recente primeiro) e o modelo
 * do sistema, que some quando a loja já tem a versão personalizada dele.
 */
export function opcoesDaCategoria(categoria: CategoriaDocumento, templates: DocumentoTemplateRow[]): OpcaoModelo[] {
  const modelo = modeloDaCategoria(categoria);
  const opcoes: OpcaoModelo[] = templates
    .filter((tpl) => tpl.is_active && tpl.categoria === categoria)
    .sort(porAtualizacao)
    .map((tpl) => {
      const conteudo = (tpl.conteudo as JSONContent) ?? VAZIO;
      const personalizado = Boolean(modelo && modeloBaseDe(conteudo) === modelo.id);
      return {
        key: tpl.id,
        titulo: tpl.titulo,
        descricao: tpl.descricao,
        origem: "loja",
        templateId: tpl.id,
        personalizado,
        dinamico: personalizado || !DEPENDE_DO_PAGAMENTO.has(categoria) || seAjustaAVenda(conteudo),
        conteudo
      };
    });
  if (modelo && !opcoes.some((opcao) => opcao.personalizado)) {
    opcoes.push({
      key: modelo.id,
      titulo: opcoes.length > 0 ? `${modelo.titulo} (modelo do sistema)` : modelo.titulo,
      descricao: modelo.descricao,
      origem: "sistema",
      templateId: null,
      personalizado: false,
      dinamico: true,
      conteudo: modelo.conteudo as JSONContent
    });
  }
  // "Outro" sem template da loja: começa em branco.
  if (opcoes.length === 0) {
    opcoes.push({
      key: "em-branco",
      titulo: "Documento em branco",
      descricao: null,
      origem: "sistema",
      templateId: null,
      personalizado: false,
      dinamico: true,
      conteudo: VAZIO
    });
  }
  return opcoes;
}

/**
 * O modelo que a venda usa sem perguntar: o personalizado da loja, depois outro template da
 * loja que sirva a qualquer venda e, por fim, o modelo do sistema. Template de caso específico
 * ("Financiado com entrada e IPVA pago") só entra se escolhido à mão em "Novo documento".
 */
export function escolhaAutomatica(opcoes: OpcaoModelo[]): OpcaoModelo {
  return (
    opcoes.find((opcao) => opcao.personalizado) ??
    opcoes.find((opcao) => opcao.origem === "loja" && opcao.dinamico) ??
    opcoes.find((opcao) => opcao.dinamico) ??
    opcoes[0]
  );
}
