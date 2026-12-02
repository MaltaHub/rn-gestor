/**
 * DOCUMENTOS (a planilha do Kaic no Playground, automática): veículos com o
 * envelope na loja (AUSENTE, ABERTO, PRONTO) — placa, responsável (o titular
 * do CRLV virado; sem titular, a situação do CRLV) e renavam, cortados em
 * blocos de 35 lado a lado. Os de CRLV AGUARDANDO (não chegou) ficam marcados
 * e repetidos num bloco à parte, em vermelho. Puro (o serviço busca as linhas).
 */
import { COR_CABECALHO_PLAYGROUND, type BlocoCompacto, type RelatorioCompacto } from "@/lib/domain/relatorios/compacto";

export const ENVELOPES_NA_LOJA = ["AUSENTE", "ABERTO", "PRONTO"] as const;

export type DocumentoRelatorio = {
  placa: string;
  renavam: string | null;
  titular: string | null;
  /** documentos.estado_transferencia (AGUARDANDO | BRANCO | PROCURACAO | VIRADO). */
  crlv: string | null;
  envelope: string | null;
};

const COR_AGUARDANDO = "#fde2e1";
const COR_NAO_VIRADO = "#f51000";

const CRLV_LABEL: Record<string, string> = {
  AGUARDANDO: "AGUARDANDO",
  BRANCO: "BRANCO",
  PROCURACAO: "PROCURAÇÃO",
  VIRADO: "VIRADO (sem titular)"
};

export function responsavelOuSituacao(doc: DocumentoRelatorio): string {
  const titular = doc.titular?.trim();
  if (titular) return titular;
  const crlv = doc.crlv?.trim().toUpperCase() ?? "";
  return CRLV_LABEL[crlv] ?? (crlv || "—");
}

/** Titulares (A–Z) primeiro; depois os sem titular, pela situação do CRLV; desempate pela placa. */
export function ordenarDocumentos(docs: DocumentoRelatorio[]): DocumentoRelatorio[] {
  return [...docs].sort((a, b) => {
    const ta = a.titular?.trim() ? 0 : 1;
    const tb = b.titular?.trim() ? 0 : 1;
    return (
      ta - tb ||
      responsavelOuSituacao(a).localeCompare(responsavelOuSituacao(b), "pt-BR") ||
      a.placa.localeCompare(b.placa, "pt-BR")
    );
  });
}

export function relatorioDocumentos(todos: DocumentoRelatorio[]): RelatorioCompacto {
  const naLoja = ordenarDocumentos(
    todos.filter((doc) => (ENVELOPES_NA_LOJA as readonly string[]).includes(String(doc.envelope ?? "").toUpperCase()))
  );
  const aguardando = naLoja.filter((doc) => String(doc.crlv ?? "").toUpperCase() === "AGUARDANDO");
  const virados = naLoja.filter((doc) => doc.titular?.trim()).length;

  const blocos: BlocoCompacto[] = [
    {
      titulo: `Veículos (${naLoja.length})`,
      corCabecalho: COR_CABECALHO_PLAYGROUND,
      colunas: [{ label: "Placa" }, { label: "Responsável", expandir: true }, { label: "Renavam" }],
      linhas: naLoja.map((doc) => ({
        celulas: [doc.placa, responsavelOuSituacao(doc), doc.renavam ?? ""],
        destaque: String(doc.crlv ?? "").toUpperCase() === "AGUARDANDO" ? COR_AGUARDANDO : null
      }))
    }
  ];
  if (aguardando.length > 0) {
    blocos.push({
      titulo: `Não virados — CRLV não chegou (${aguardando.length})`,
      corCabecalho: COR_NAO_VIRADO,
      corTextoCabecalho: "#ffffff",
      colunas: [{ label: "Placa", expandir: true }],
      linhas: aguardando.map((doc) => ({ celulas: [doc.placa] }))
    });
  }

  return {
    titulo: "Documentos",
    resumo: [`Total: ${naLoja.length}`, `Virados: ${virados}`, `Aguardando CRLV: ${aguardando.length}`],
    blocos,
    colunasNaFolha: 3,
    linhasPorBloco: 35,
    orientacao: "retrato",
    legenda: aguardando.length > 0 ? [{ cor: COR_AGUARDANDO, label: "CRLV aguardando" }] : []
  };
}
