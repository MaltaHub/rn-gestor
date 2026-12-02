/**
 * Documento com mais de uma folha: separa o conteúdo em páginas A4 (recriando a margem em
 * cada uma) e põe no rodapé o documento e a página. Documento de UMA folha não é tocado — é o
 * caso comum e o caminho que já imprime igual ao editor.
 */
import { PX_PER_MM } from "@/components/vendedor/word/extensions/floating";

const PAGINA_MM = 297;
// Mesmo transbordo que o editor e a folha única toleram (ver buildPrintCss).
const FOLGA_PX = 6;

export type BlocoMedido =
  | { tipo: "fluxo"; topo: number; base: number }
  /** Quebra manual (Ctrl+Enter): não sai no papel, só muda de página. */
  | { tipo: "quebra" }
  /** Posição livre, em mm a partir da área de conteúdo da 1ª folha (como no editor). */
  | { tipo: "flutuante"; topoMm: number };

/** Página (0, 1...) de cada bloco. Puro: só as medidas. */
export function distribuirEmPaginas(blocos: BlocoMedido[], alturaUtil: number, marginMm: number): number[] {
  let pagina = 0;
  let inicio: number | null = null;
  return blocos.map((bloco) => {
    if (bloco.tipo === "flutuante") return Math.max(0, Math.floor((bloco.topoMm + marginMm) / PAGINA_MM));
    if (bloco.tipo === "quebra") {
      pagina += 1;
      inicio = null;
      return pagina;
    }
    if (inicio === null) inicio = bloco.topo;
    else if (bloco.base - inicio > alturaUtil) {
      pagina += 1;
      inicio = bloco.topo;
    }
    return pagina;
  });
}

function medir(el: HTMLElement): BlocoMedido {
  if (el.classList.contains("word-page-break")) return { tipo: "quebra" };
  if (el.style.position === "absolute") return { tipo: "flutuante", topoMm: Number.parseFloat(el.style.top) || 0 };
  const { top, bottom } = el.getBoundingClientRect();
  return { tipo: "fluxo", topo: top, base: bottom };
}

function rodape(doc: Document, rotulo: string, pagina: number, total: number): HTMLElement {
  const el = doc.createElement("div");
  el.className = "word-print-footer";
  const nome = doc.createElement("span");
  nome.textContent = rotulo;
  const numero = doc.createElement("span");
  numero.textContent = `Página ${pagina} de ${total}`;
  el.append(nome, numero);
  return el;
}

/** Pagina o documento já montado na janela de impressão. Devolve quantas folhas ele tem. */
export function paginarParaImpressao(doc: Document, rotulo: string, marginMm: number): number {
  const raiz = doc.querySelector<HTMLElement>(".word-print");
  const conteudo = raiz?.querySelector<HTMLElement>(".word-print-anchor");
  if (!raiz || !conteudo) return 1;

  const filhos = Array.from(conteudo.children) as HTMLElement[];
  const alturaUtil = (PAGINA_MM - 2 * marginMm) * PX_PER_MM + FOLGA_PX;
  const paginas = distribuirEmPaginas(filhos.map(medir), alturaUtil, marginMm);
  const total = Math.max(0, ...paginas) + 1;
  if (total === 1) return 1;

  const ancoras: HTMLElement[] = [];
  const folhas = Array.from({ length: total }, (_, indice) => {
    const folha = doc.createElement("div");
    folha.className = "word-print-page";
    const ancora = doc.createElement("div");
    ancora.className = "word-print-anchor";
    ancoras.push(ancora);
    folha.append(ancora, rodape(doc, rotulo, indice + 1, total));
    return folha;
  });

  filhos.forEach((el, indice) => {
    if (el.classList.contains("word-page-break")) return;
    const pagina = paginas[indice];
    // A posição livre conta a partir da 1ª folha: na folha N desconta as anteriores.
    const livres = [el, ...Array.from(el.querySelectorAll<HTMLElement>("[style]"))].filter((item) => item.style.position === "absolute");
    for (const item of livres) item.style.top = `${(Number.parseFloat(item.style.top) || 0) - pagina * PAGINA_MM}mm`;
    ancoras[pagina].append(el);
  });

  raiz.classList.add("is-paginado");
  raiz.replaceChildren(...folhas);
  return total;
}
