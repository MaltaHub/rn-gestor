/** O envelope e GUARDADO; chave reserva e procuracao ficam NO ENVELOPE. */
export function guardadoLabel(item: string) {
  return item === "envelope" ? "Guardado" : "No envelope";
}

/** Onde o item esta: quem explica e a observacao (o usuario da linha e so quem registrou). */
export function situacaoEnvelope(row: { item: string; status: string; observacao: string | null }) {
  if (row.status === "no_envelope") return guardadoLabel(row.item);
  return row.observacao?.trim() || "Sem observação";
}
