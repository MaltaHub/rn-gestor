/**
 * Impressão em LAYOUT COMPACTO (inspirada no Playground) — puro: roda no
 * navegador e no servidor. Em vez de uma tabela larga por seção com faixa
 * pesada, monta BLOCOS (título com contagem + tabela enxuta de cabeçalho
 * amarelo) que fluem em colunas na folha, como o Kaic monta à mão no
 * Playground. Bloco grande é cortado em pedaços de `linhasPorBloco` (o "Virados
 * 1 / Virados 2" do Playground) para caber numa coluna da página.
 *
 * As FOLHAS são calculadas aqui (como o Playground faz), e não pelo navegador: colunas
 * CSS na impressão deixavam folha em branco e espaço sobrando. A altura da linha é fixa.
 *
 * É uma OPÇÃO de impressão: o layout padrão do grid continua igual.
 */

/** `expandir`: a coluna ocupa a sobra e corta com "…" (padrão: a 1ª). */
export type ColunaCompacta = { label: string; alinhar?: "esquerda" | "direita"; expandir?: boolean };

export type LinhaCompacta = {
  celulas: string[];
  /** Cor de fundo da linha (destaque), hex. */
  destaque?: string | null;
};

export type BlocoCompacto = {
  titulo: string;
  colunas: ColunaCompacta[];
  linhas: LinhaCompacta[];
  /** Cor do cabeçalho das colunas (padrão: o amarelo do Playground). */
  corCabecalho?: string;
  /** Cor do texto do cabeçalho (padrão: escuro). */
  corTextoCabecalho?: string;
  /** Sem a linha de cabeçalho das colunas (lista simples, ex.: só placas). */
  semCabecalho?: boolean;
};

export type RelatorioCompacto = {
  titulo: string;
  /** Selos ao lado do título (totais). */
  resumo: string[];
  blocos: BlocoCompacto[];
  /** Blocos lado a lado na folha (1 a 4). */
  colunasNaFolha: number;
  /** Corte de blocos longos. */
  linhasPorBloco: number;
  orientacao: "retrato" | "paisagem";
  legenda?: Array<{ cor: string; label: string }>;
};

export const COR_CABECALHO_PLAYGROUND = "#e4ff1a";

const HEX = /^#[0-9a-f]{6}$/i;

function cor(value: string | null | undefined, fallback: string): string {
  return value && HEX.test(value) ? value : fallback;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function limitarColunasNaFolha(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 2;
}

export function limitarLinhasPorBloco(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(200, Math.max(5, n)) : 40;
}

/** Corta blocos maiores que `max` linhas; os pedaços seguintes ganham "(cont.)". */
export function dividirBlocos(blocos: BlocoCompacto[], max: number): BlocoCompacto[] {
  const limite = limitarLinhasPorBloco(max);
  return blocos.flatMap((bloco) => {
    if (bloco.linhas.length <= limite) return [bloco];
    const partes: BlocoCompacto[] = [];
    for (let inicio = 0; inicio < bloco.linhas.length; inicio += limite) {
      partes.push({
        ...bloco,
        titulo: inicio === 0 ? bloco.titulo : `${bloco.titulo} (cont.)`,
        linhas: bloco.linhas.slice(inicio, inicio + limite)
      });
    }
    return partes;
  });
}

/** Texto legível sobre um fundo (destaque): escuro em fundo claro, branco em escuro. */
function textoSobre(fundo: string): string {
  const hex = fundo.slice(1);
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 150 ? "#0f172a" : "#ffffff";
}

function classesDaColuna(bloco: BlocoCompacto, index: number): string {
  const coluna = bloco.colunas[index];
  const expande = bloco.colunas.some((item) => item.expandir) ? coluna.expandir : index === 0;
  const classes = [expande ? "x" : "", coluna.alinhar === "direita" ? "num" : ""].filter(Boolean).join(" ");
  return classes ? ` class="${classes}"` : "";
}

function blocoHtml(bloco: BlocoCompacto): string {
  const fundoCab = cor(bloco.corCabecalho, COR_CABECALHO_PLAYGROUND);
  const textoCab = cor(bloco.corTextoCabecalho, "#1f2937");
  const span = Math.max(1, bloco.colunas.length);
  const cabecalho = bloco.semCabecalho
    ? ""
    : `<tr class="cols">${bloco.colunas
        .map(
          (coluna, index) =>
            `<th style="background-color:${fundoCab} !important;color:${textoCab} !important;"${classesDaColuna(bloco, index)}>${escapeHtml(coluna.label)}</th>`
        )
        .join("")}</tr>`;
  const corpo = bloco.linhas
    .map((linha) => {
      const destaque = linha.destaque && HEX.test(linha.destaque) ? linha.destaque : null;
      const estilo = destaque ? ` style="background-color:${destaque} !important;color:${textoSobre(destaque)} !important;"` : "";
      const celulas = bloco.colunas
        .map((_coluna, index) => `<td${classesDaColuna(bloco, index)}>${escapeHtml(linha.celulas[index] ?? "") || "&nbsp;"}</td>`)
        .join("");
      return `<tr${estilo}>${celulas}</tr>`;
    })
    .join("");
  return `<section class="bloco"><table><thead><tr class="titulo"><th colspan="${span}">${escapeHtml(bloco.titulo)}</th></tr>${cabecalho}</thead><tbody>${corpo}</tbody></table></section>`;
}

// ------------------------------------------------------------------ folhas

/** Área útil da A4 a 96 dpi com margem de 4mm (a mesma conta do Playground). */
const AREA_FOLHA = {
  retrato: { largura: 764, altura: 1093 },
  paisagem: { largura: 1092, altura: 763 }
} as const;

export const ALTURA_LINHA = 20;
const ALTURA_TITULO = 22;
const ESPACO_BLOCO = 14;
const ALTURA_CABECALHO_FOLHA = 46;

export function alturaDoBloco(bloco: BlocoCompacto): number {
  return ALTURA_TITULO + (bloco.semCabecalho ? 0 : ALTURA_LINHA) + bloco.linhas.length * ALTURA_LINHA;
}

/**
 * Distribui os blocos em folhas → colunas → blocos, na ordem: enche a coluna,
 * passa para a próxima e, sem coluna livre, abre outra folha. Bloco maior que
 * a coluna é cortado antes (nunca fica pela metade entre duas folhas).
 */
export function paginar(relatorio: RelatorioCompacto): BlocoCompacto[][][] {
  const area = AREA_FOLHA[relatorio.orientacao === "paisagem" ? "paisagem" : "retrato"];
  const disponivel = area.altura - ALTURA_CABECALHO_FOLHA;
  const cabem = Math.floor((disponivel - ALTURA_TITULO - ALTURA_LINHA) / ALTURA_LINHA);
  const blocos = dividirBlocos(relatorio.blocos, Math.min(limitarLinhasPorBloco(relatorio.linhasPorBloco), cabem));
  const colunas = limitarColunasNaFolha(relatorio.colunasNaFolha);
  const novaFolha = () => Array.from({ length: colunas }, () => [] as BlocoCompacto[]);

  const folhas: BlocoCompacto[][][] = [];
  let folha = novaFolha();
  let coluna = 0;
  let usado = 0;
  for (const bloco of blocos) {
    const altura = alturaDoBloco(bloco);
    if (usado > 0 && usado + altura > disponivel) {
      coluna += 1;
      usado = 0;
      if (coluna >= colunas) {
        folhas.push(folha);
        folha = novaFolha();
        coluna = 0;
      }
    }
    folha[coluna].push(bloco);
    // O espaço separa blocos: o último da coluna não precisa dele.
    usado += altura + ESPACO_BLOCO;
  }
  folhas.push(folha);
  return folhas;
}

export type OpcoesHtmlCompacto = { agora?: Date; timeZone?: string };

export function buildCompactPrintHtml(relatorio: RelatorioCompacto, opcoes: OpcoesHtmlCompacto = {}): string {
  const agora = opcoes.agora ?? new Date();
  const quando = `${agora.toLocaleDateString("pt-BR", { timeZone: opcoes.timeZone })} ${agora.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: opcoes.timeZone
  })}`;
  const paisagem = relatorio.orientacao === "paisagem";
  const area = AREA_FOLHA[paisagem ? "paisagem" : "retrato"];
  const folhas = paginar(relatorio);
  const selos = [quando, ...relatorio.resumo].map((texto) => `<span class="selo">${escapeHtml(texto)}</span>`).join("");
  const legenda = (relatorio.legenda ?? [])
    .filter((item) => HEX.test(item.cor))
    .map((item) => `<span class="selo"><i style="background:${item.cor} !important"></i>${escapeHtml(item.label)}</span>`)
    .join("");
  const titulo = escapeHtml(relatorio.titulo);

  const paginas = folhas
    .map((colunas, index) => {
      const cabecalho =
        index === 0
          ? `<header><h1>${titulo}</h1><div class="selos">${selos}${legenda}</div></header>`
          : `<header><h1>${titulo}</h1><div class="selos"><span class="selo">folha ${index + 1} de ${folhas.length}</span></div></header>`;
      const corpo = colunas.map((blocos) => `<div class="coluna">${blocos.map(blocoHtml).join("")}</div>`).join("");
      return `<section class="pagina">${cabecalho}<div class="colunas">${corpo}</div></section>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>${titulo}</title>
    <style>
      @page { size: A4 ${paisagem ? "landscape" : "portrait"}; margin: 4mm; }
      *, *::before, *::after { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      html, body { margin: 0; background: #ffffff; color: #0f172a; font-family: "Segoe UI", Arial, sans-serif; }
      .acoes { position: fixed; top: 8px; right: 8px; display: flex; gap: 6px; z-index: 10; }
      .acoes button { height: 32px; padding: 0 12px; border: 1px solid #cbd5e1; background: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
      .pagina { width: 100%; break-after: page; page-break-after: always; }
      .pagina:last-child { break-after: auto; page-break-after: auto; }
      header { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: 12px; height: ${ALTURA_CABECALHO_FOLHA - 6}px; margin: 0 0 6px; overflow: hidden; }
      h1 { margin: 0; font-size: 16px; white-space: nowrap; }
      .selos { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
      .selo { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border: 1px solid #cbd5e1; color: #475569; font-size: 10.5px; font-weight: 600; white-space: nowrap; }
      .selo i { display: inline-block; width: 9px; height: 9px; }
      .colunas { display: flex; align-items: flex-start; gap: 3mm; }
      .coluna { flex: 1 1 0; min-width: 0; }
      .bloco { margin: 0 0 ${ESPACO_BLOCO}px; }
      .bloco:last-child { margin-bottom: 0; }
      table { width: 100%; border-collapse: collapse; }
      tr { height: ${ALTURA_LINHA}px; }
      th, td { border: 1px solid #cbd5e1; padding: 0 4px; height: ${ALTURA_LINHA}px; line-height: 1; font-size: 11px; font-weight: 500; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; width: 1%; }
      th.x, td.x { width: 100%; max-width: 1px; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      tr.titulo { height: ${ALTURA_TITULO}px; }
      tr.titulo th { width: auto; max-width: none; border: 0; padding: 0 2px; height: ${ALTURA_TITULO}px; font-size: 12.5px; font-weight: 700; color: #0f172a; background: transparent; }
      tr.cols th { font-weight: 700; }
      @media screen {
        body { padding: 12px; background: #e2e8f0; }
        .pagina { width: ${area.largura + 30}px; margin: 0 auto 12px; padding: 15px; background: #fff; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.15); }
        .pagina:first-child header { padding-right: 110px; }
      }
      @media print { .acoes { display: none !important; } }
    </style>
  </head>
  <body>
    <div class="acoes"><button type="button" onclick="window.focus(); window.print();">Imprimir</button><button type="button" onclick="window.close();" aria-label="Fechar">×</button></div>
    <main>${paginas}</main>
  </body>
</html>`;
}
