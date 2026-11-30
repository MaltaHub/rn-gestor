/**
 * Colunas que SAÍRAM do banco e que alimentadores antigos do Playground ainda citam.
 * Sem isto o servidor recusa o alimentador inteiro ("Filtro/Ordenação não permitida
 * para coluna"). Roda na migração da pasta (local e nuvem), antes da normalização.
 *
 * documentos.responsavel_virado (texto que misturava estado e nome; removido em
 * 2026-11-09, reestruturação documental):
 *  - filtro  -> estado_transferencia ("NÃO CHEGOU" = AGUARDANDO; BRANCO; PROCURAÇÃO;
 *               qualquer nome de titular = VIRADO)
 *  - ordem   -> estado_transferencia
 *  - coluna  -> responsavel_virado_id (o titular), mantendo rótulo e estilo
 */
type UnknownRecord = Record<string, unknown>;

const LEGADO = "responsavel_virado";
const COLUNA_NOVA = "responsavel_virado_id";
const FILTRO_NOVO = "estado_transferencia";

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
}

/** "=NÃO CHEGOU" / "AZ SEGUROS|BRANCO|PROCURAÇÃO" -> filtro equivalente da situação do CRLV. */
export function traduzirFiltroResponsavelVirado(valor: string): string {
  const exato = valor.trim().startsWith("=");
  const tokens = valor.trim().replace(/^=/, "").split("|").map(semAcento).filter(Boolean);
  const estados = new Set<string>();
  for (const token of tokens) {
    if (token === "NAO CHEGOU" || token === "AGUARDANDO") estados.add("AGUARDANDO");
    else if (token === "BRANCO") estados.add("BRANCO");
    else if (token === "PROCURACAO") estados.add("PROCURACAO");
    else estados.add("VIRADO"); // nome de titular
  }
  const ordem = ["AGUARDANDO", "BRANCO", "PROCURACAO", "VIRADO"].filter((estado) => estados.has(estado));
  if (ordem.length === 0) return "";
  return ordem.length === 1 && exato ? `=${ordem[0]}` : ordem.join("|");
}

function renomearChave(mapa: unknown, de: string, para: string): unknown {
  if (!isRecord(mapa) || !(de in mapa)) return mapa;
  const { [de]: valor, ...resto } = mapa;
  return para in resto ? resto : { ...resto, [para]: valor };
}

function trocarNaLista(lista: unknown, de: string, para: string): unknown {
  if (!Array.isArray(lista)) return lista;
  const trocada = lista.map((item) => (item === de ? para : item));
  return trocada.filter((item, indice) => trocada.indexOf(item) === indice);
}

function migrarQuery(query: unknown): unknown {
  if (!isRecord(query)) return query;
  let filters = query.filters;
  if (isRecord(filters) && typeof filters[LEGADO] === "string") {
    const { [LEGADO]: antigo, ...resto } = filters;
    const traduzido = traduzirFiltroResponsavelVirado(antigo as string);
    filters = traduzido && !(FILTRO_NOVO in resto) ? { ...resto, [FILTRO_NOVO]: traduzido } : resto;
  }
  const sort = Array.isArray(query.sort)
    ? query.sort
        .map((regra) => (isRecord(regra) && regra.column === LEGADO ? { ...regra, column: FILTRO_NOVO } : regra))
        .filter((regra, indice, todas) => !isRecord(regra) || todas.findIndex((outra) => isRecord(outra) && outra.column === regra.column) === indice)
    : query.sort;
  return { ...query, filters, sort };
}

export function migrarColunasLegadasDoAlimentador(raw: UnknownRecord): UnknownRecord {
  if (raw.table !== "documentos") return raw;
  const cita = JSON.stringify(raw).includes(`"${LEGADO}"`);
  if (!cita) return raw;

  return {
    ...raw,
    columns: trocarNaLista(raw.columns, LEGADO, COLUNA_NOVA),
    columnLabels: renomearChave(raw.columnLabels, LEGADO, COLUNA_NOVA),
    columnStyles: renomearChave(raw.columnStyles, LEGADO, COLUNA_NOVA),
    displayColumnOverrides: renomearChave(raw.displayColumnOverrides, LEGADO, COLUNA_NOVA),
    anchorFilterColumns: trocarNaLista(raw.anchorFilterColumns, LEGADO, FILTRO_NOVO),
    query: migrarQuery(raw.query),
    fragments: Array.isArray(raw.fragments)
      ? raw.fragments.map((fragmento) =>
          isRecord(fragmento)
            ? { ...fragmento, ...(fragmento.column === LEGADO ? { column: FILTRO_NOVO } : {}), ...(isRecord(fragmento.query) ? { query: migrarQuery(fragmento.query) } : {}) }
            : fragmento
        )
      : raw.fragments
  };
}
