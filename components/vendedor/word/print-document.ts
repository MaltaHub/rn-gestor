import { alertDialog } from "@/components/ui/dialog/confirm";
import { getSchema, type JSONContent } from "@tiptap/core";
import { DOMSerializer, Node as PMNode, type Schema } from "@tiptap/pm/model";
import { escapeHtml } from "@/components/ui-grid/value-format";
import { buildExtensions, normalizeDoc, resolveDoc, type ResolveOptions } from "@/components/vendedor/word/tiptap-config";
import { docTypographyCss } from "@/components/vendedor/word/doc-styles";
import { paginarParaImpressao } from "@/components/vendedor/word/paginas-impressao";
import type { VendaDocContext } from "@/lib/domain/venda-documentos/variables";

/**
 * Gera o HTML do documento com os tokens `${...}` ja resolvidos (preview/print).
 *
 * Usa o DOMSerializer nativo do ProseMirror com o `document` real do navegador
 * (NAO `@tiptap/html`/zeed-dom, que DESCARTA o atributo `style` — derrubando
 * cor/fonte/tamanho/realce/alinhamento do texto e largura/posicao da imagem).
 */

// Schema e serializador montados UMA vez (antes: a cada miniatura/preview).
let cached: { schema: Schema; serializer: DOMSerializer } | null = null;
function schemaAndSerializer() {
  if (!cached) {
    const schema = getSchema(buildExtensions());
    cached = { schema, serializer: DOMSerializer.fromSchema(schema) };
  }
  return cached;
}

/** Parágrafo "vazio" (sem conteúdo ou só com texto em branco). */
function isEmptyParagraph(node: JSONContent): boolean {
  if (node?.type !== "paragraph") return false;
  const content = node.content ?? [];
  if (content.length === 0) return true;
  return content.every((child) => child.type === "text" && !(child.text ?? "").trim());
}

/**
 * Remove parágrafos vazios no FIM do documento. Sem isso, uma linha em branco
 * final empurra o conteúdo para uma 2ª folha quase vazia na impressão (o editor
 * tolera ~6px e mostra só 1 folha — daí a infidelidade).
 */
function trimTrailingEmptyParagraphs(doc: JSONContent): JSONContent {
  if (!Array.isArray(doc.content)) return doc;
  const content = [...doc.content];
  while (content.length > 1 && isEmptyParagraph(content[content.length - 1])) content.pop();
  return { ...doc, content };
}

export function renderDocumentHTML(doc: JSONContent, ctx: VendaDocContext, options: ResolveOptions = {}): string {
  const resolved = resolveDoc(normalizeDoc(doc), ctx, options) ?? { type: "doc", content: [{ type: "paragraph" }] };
  const trimmed = trimTrailingEmptyParagraphs(resolved);
  const { schema, serializer } = schemaAndSerializer();
  const node = PMNode.fromJSON(schema, trimmed);
  const container = document.createElement("div");
  container.appendChild(serializer.serializeFragment(node.content, { document }));
  return container.innerHTML;
}

function buildPrintCss(marginMm: number): string {
  return `
  @page { size: A4; margin: 0; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; }
  /* Pagina A4 com a margem como padding. O rodape e 6px menor que a margem
     (imperceptivel) para absorver o mesmo transbordo de ~6px que o editor
     tolera — assim conteudo de "1 folha no editor" nao vira 2 na impressao. */
  .word-print {
    width: 210mm;
    padding: ${marginMm}mm ${marginMm}mm calc(${marginMm}mm - 6px);
    margin: 0 auto;
  }
  /* Ultimo bloco sem margem inferior: evita empurrar para a folha seguinte. */
  .word-print-anchor > :last-child { margin-bottom: 0 !important; }
  /* Ancora dos flutuantes: a AREA DE CONTEUDO (dentro das margens) — no
     editor o ancora e o proprio .ProseMirror (position:relative), que comeca
     depois do padding do papel. Sem este wrapper o print ancorava no canto
     do papel e a posicao saia deslocada pela margem (logo "subia" 18mm). */
  .word-print-anchor { position: relative; }
  /* Tipografia compartilhada com o editor/preview (doc-styles.ts). */
  ${docTypographyCss(".word-print")}
  /* Quebra manual: pagina nova + espacador recriando a margem superior. */
  .word-page-break { break-before: page; page-break-before: always; height: ${marginMm}mm; }
  .word-img-wrap { display: inline-block; }
  .word-img-handle { display: none; }
  /* Duas folhas ou mais (paginas-impressao.ts): cada folha com a sua margem e o rodape. */
  .word-print.is-paginado { padding: 0; }
  .word-print-page {
    position: relative;
    box-sizing: border-box;
    width: 210mm;
    min-height: calc(297mm - 1px);
    padding: ${marginMm}mm;
    break-after: page;
    page-break-after: always;
  }
  .word-print-page:last-child { break-after: auto; page-break-after: auto; }
  .word-print .word-print-footer {
    position: absolute;
    left: ${marginMm}mm;
    right: ${marginMm}mm;
    bottom: ${Math.max(3, (marginMm - 6) / 2)}mm;
    display: flex;
    justify-content: space-between;
    gap: 8mm;
    padding-top: 1mm;
    border-top: 0.5pt solid #999;
    font: 8pt/1.2 Arial, sans-serif;
    color: #444;
  }
  .word-print-footer span:last-child { white-space: nowrap; }
  @media print { .no-print { display: none !important; } }
`;
}

/** Sem janela (pop-up bloqueado, app instalado): imprime por um quadro invisivel na propria pagina. */
function janelaEmQuadro(): Window | null {
  const quadro = document.createElement("iframe");
  quadro.setAttribute("aria-hidden", "true");
  quadro.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0";
  document.body.appendChild(quadro);
  const win = quadro.contentWindow;
  if (!win) {
    quadro.remove();
    return null;
  }
  win.addEventListener("afterprint", () => window.setTimeout(() => quadro.remove(), 500));
  return win;
}

/**
 * Monta o documento numa janela e abre a tela do navegador para salvar em PDF ou
 * imprimir (padrao do app, que nao usa lib de PDF — ver components/ui-grid/print-job.ts).
 * O titulo e o nome do arquivo; com duas folhas ou mais ele tambem vai no rodape, com a
 * pagina. Chame a partir de um clique (o navegador só libera a janela com interação recente).
 */
export function printDocument(bodyHTML: string, title: string, marginMm = 18): void {
  const win = window.open("", "_blank", "width=900,height=1200") ?? janelaEmQuadro();
  if (!win) {
    void alertDialog({ title: "Não foi possível abrir a impressão", message: "Verifique se o navegador está bloqueando pop-ups para este site e tente de novo." });
    return;
  }

  win.document.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" />` +
      `<title>${escapeHtml(title)}</title><style>${buildPrintCss(marginMm)}</style></head>` +
      `<body><div class="word-print"><div class="word-print-anchor">${bodyHTML}</div></div></body></html>`
  );
  win.document.close();
  win.focus();

  // Dispara o print UMA vez só: o onload e o fallback por timeout chamavam
  // print() os dois, abrindo o diálogo duas vezes (o usuário fechava um e
  // aparecia outro). O guard garante uma única chamada.
  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      paginarParaImpressao(win.document, title, marginMm);
      win.print();
    } catch {
      /* janela fechada pelo usuario */
    }
  };
  win.onload = triggerPrint;
  // Fallback: alguns navegadores nao disparam onload em about:blank.
  window.setTimeout(triggerPrint, 400);
}
