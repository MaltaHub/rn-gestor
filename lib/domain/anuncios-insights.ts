/**
 * lib/domain/anuncios-insights.ts
 *
 * UNICA FONTE DE VERDADE para toda a logica de insights de anuncios.
 *
 * Para adicionar um novo tipo de insight:
 *   1. Adicione o codigo em ANUNCIO_INSIGHT_CODE
 *   2. Adicione a mensagem padrao em ANUNCIO_INSIGHT_MESSAGES
 *   3. Insira em ANUNCIO_INSIGHT_PRIORITY na posicao visual desejada (index 0 = maior prioridade)
 *   4. Mapeie a classe CSS em ANUNCIO_INSIGHT_ROW_CLASS
 *   5. Adicione a extracao de flag em extractInsightFlagsFromRow
 *   6. Adicione a condicao em collectInsightItems
 *
 * Nenhum outro arquivo deve definir mensagens, prioridades ou classes CSS de insight.
 */

export const ANUNCIO_INSIGHT_CODE = {
  /** Veiculo de referencia sem anuncio cadastrado */
  ANUNCIO_SEM_REFERENCIA: "ANUNCIO_SEM_REFERENCIA",
  /** Veiculo repetido sem anuncio proprio, em grupo anunciado, com preco diferente */
  AUSENTE_EXTRA: "AUSENTE_EXTRA",
  /** Veiculo repetido com anuncio ativo no grupo; trata-se como preco extra */
  ANUNCIO_PRECO_EXTRA: "ANUNCIO_PRECO_EXTRA",
  /** Veiculo anunciado foi vendido: mover o anuncio para um repetido disponivel sem anuncio proprio */
  SUBSTITUIR_ANUNCIO_REPRESENTANTE: "SUBSTITUIR_ANUNCIO_REPRESENTANTE",
  /** Anuncio precisa ser atualizado (preco divergente) */
  ATUALIZAR_ANUNCIO: "ATUALIZAR_ANUNCIO",
  /** Veiculo vendido/fora de estoque sem repetido disponivel - anuncio deve ser apagado */
  APAGAR_ANUNCIO_RECOMENDADO: "APAGAR_ANUNCIO_RECOMENDADO",
} as const;

export type AnuncioInsightCode =
  (typeof ANUNCIO_INSIGHT_CODE)[keyof typeof ANUNCIO_INSIGHT_CODE];

export function isAnuncioInsightCode(value: unknown): value is AnuncioInsightCode {
  return typeof value === "string" && (Object.values(ANUNCIO_INSIGHT_CODE) as string[]).includes(value);
}

/**
 * Ordem de prioridade: index 0 = exibido primeiro / determina a cor da linha do grid.
 * Reordene este array para mudar qual insight "ganha" visualmente.
 */
export const ANUNCIO_INSIGHT_PRIORITY: readonly AnuncioInsightCode[] = [
  ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE,
  ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO,
  ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO,
  ANUNCIO_INSIGHT_CODE.AUSENTE_EXTRA,
  ANUNCIO_INSIGHT_CODE.ANUNCIO_PRECO_EXTRA,
  ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA,
] as const;

/**
 * Peso de cada insight. Quando mais de um se aplica a mesma linha, vence o de
 * MAIOR peso e ele ANULA os demais (so 1 insight por linha). Hierarquia pedida:
 *   substituir > apagar > atualizar preco > demais.
 */
export const ANUNCIO_INSIGHT_WEIGHT: Record<AnuncioInsightCode, number> = {
  [ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE]: 100,
  [ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO]: 90,
  [ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO]: 80,
  [ANUNCIO_INSIGHT_CODE.AUSENTE_EXTRA]: 50,
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_PRECO_EXTRA]: 40,
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA]: 30,
};

/**
 * Mensagens de fallback - usadas quando o backend nao fornece mensagem especifica.
 * Edite aqui para alterar os textos exibidos no grid e nos paineis de insight.
 */
export const ANUNCIO_INSIGHT_MESSAGES: Record<AnuncioInsightCode, string> = {
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA]:
    "Veiculo de referencia sem anuncio cadastrado.",
  [ANUNCIO_INSIGHT_CODE.AUSENTE_EXTRA]:
    "Veiculo repetido sem anuncio proprio, em grupo ja anunciado, com preco diferente.",
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_PRECO_EXTRA]:
    "Veiculo repetido com anuncio ativo no grupo; tratar como preco extra antes de anunciar.",
  [ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE]:
    "Veiculo vendido: substituir o anuncio pelo repetido disponivel sem anuncio proprio.",
  [ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO]:
    "Preco do anuncio diferente do preco atual do carro.",
  [ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO]:
    "Recomendado apagar anuncio: veiculo vendido/fora de estoque, sem repetido disponivel.",
};

/**
 * Classe CSS aplicada a linha do grid quando este insight e o de maior prioridade.
 * As classes devem estar definidas em globals.css.
 */
export const ANUNCIO_INSIGHT_ROW_CLASS: Record<AnuncioInsightCode, string> = {
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA]: "sheet-row-missing-data",
  [ANUNCIO_INSIGHT_CODE.AUSENTE_EXTRA]: "sheet-row-price-extra",
  [ANUNCIO_INSIGHT_CODE.ANUNCIO_PRECO_EXTRA]: "sheet-row-price-extra",
  [ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE]: "sheet-row-warning",
  [ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO]: "sheet-row-warning",
  [ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO]: "sheet-row-delete",
};

export type AnuncioInsightItem = {
  code: AnuncioInsightCode;
  message: string;
};

/**
 * Flags de insight normalizadas - input canonico para toda a logica de insight.
 * Podem ser derivadas de uma linha do grid, de uma resposta de API, etc.
 */
export type AnuncioInsightFlags = {
  hasPendingAction: boolean;
  deleteRecommended: boolean;
  replaceRecommended: boolean;
  missingData: boolean;
  /** Codigo bruto do backend (informativo) */
  insightCode: string | null;
  /** Mensagem bruta do backend - sobrepoe o padrao quando nao vazia */
  insightMessage: string | null;
};

/**
 * Coleta todos os insights ativos a partir das flags, deduplicados e ordenados por prioridade.
 *
 * Esta e a funcao canonica - todos os outros helpers derivam dela.
 * Para alterar o comportamento do calculo, edite apenas esta funcao e as constantes acima.
 */
export function collectInsightItems(flags: AnuncioInsightFlags): AnuncioInsightItem[] {
  const backendPrimary = normalizeInsightCode(flags.insightCode);
  if (backendPrimary) {
    return [
      {
        code: backendPrimary,
        message:
          flags.insightMessage?.trim() ||
          ANUNCIO_INSIGHT_MESSAGES[backendPrimary],
      },
    ];
  }

  const raw: AnuncioInsightItem[] = [];

  if (flags.replaceRecommended) {
    raw.push({
      code: ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE,
      message: ANUNCIO_INSIGHT_MESSAGES[ANUNCIO_INSIGHT_CODE.SUBSTITUIR_ANUNCIO_REPRESENTANTE],
    });
  }

  if (flags.deleteRecommended) {
    raw.push({
      code: ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO,
      message: ANUNCIO_INSIGHT_MESSAGES[ANUNCIO_INSIGHT_CODE.APAGAR_ANUNCIO_RECOMENDADO],
    });
  }

  if (flags.hasPendingAction) {
    const customMessage = flags.insightMessage?.trim();
    raw.push({
      code: ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO,
      message: customMessage || ANUNCIO_INSIGHT_MESSAGES[ANUNCIO_INSIGHT_CODE.ATUALIZAR_ANUNCIO],
    });
  }

  if (flags.missingData) {
    raw.push({
      code: ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA,
      message: ANUNCIO_INSIGHT_MESSAGES[ANUNCIO_INSIGHT_CODE.ANUNCIO_SEM_REFERENCIA],
    });
  }

  if (raw.length === 0) return [];

  // Peso: o insight de maior peso ANULA os demais (so 1 por linha).
  const dominant = raw.reduce((best, item) =>
    (ANUNCIO_INSIGHT_WEIGHT[item.code] ?? 0) > (ANUNCIO_INSIGHT_WEIGHT[best.code] ?? 0) ? item : best
  );

  return [dominant];
}

function normalizeInsightCode(value: string | null): AnuncioInsightCode | null {
  if (!value) return null;
  const known = Object.values(ANUNCIO_INSIGHT_CODE) as string[];
  const normalized = value.trim().toUpperCase();
  return known.includes(normalized) ? (normalized as AnuncioInsightCode) : null;
}

/** Retorna o insight de maior prioridade, ou null se nenhum estiver ativo. */
export function resolvePrimaryInsight(flags: AnuncioInsightFlags): AnuncioInsightItem | null {
  return collectInsightItems(flags)[0] ?? null;
}

/** Retorna a classe CSS de linha do grid para o insight de maior prioridade. */
export function getAnuncioRowClass(flags: AnuncioInsightFlags): string {
  const primary = resolvePrimaryInsight(flags);
  if (!primary) return "";
  return ANUNCIO_INSIGHT_ROW_CLASS[primary.code] ?? "";
}

/** Extrai flags normalizadas de uma linha bruta do grid (usa colunas privadas __ ). */
export function extractInsightFlagsFromRow(row: Record<string, unknown>): AnuncioInsightFlags {
  return {
    hasPendingAction: row.__has_pending_action === true,
    deleteRecommended: row.__delete_recommended === true,
    replaceRecommended: row.__replace_recommended === true,
    missingData: row.__missing_data === true,
    insightCode: typeof row.__insight_code === "string" ? row.__insight_code : null,
    insightMessage: typeof row.__insight_message === "string" ? row.__insight_message : null,
  };
}

/** Atalho: deriva os items de insight diretamente de uma linha bruta do grid. */
export function buildInsightItemsFromRow(row: Record<string, unknown>): AnuncioInsightItem[] {
  return collectInsightItems(extractInsightFlagsFromRow(row));
}

/** Atalho: retorna a mensagem do insight primario a partir de uma linha, ou null. */
export function getPrimaryInsightMessageFromRow(row: Record<string, unknown>): string | null {
  return resolvePrimaryInsight(extractInsightFlagsFromRow(row))?.message ?? null;
}
