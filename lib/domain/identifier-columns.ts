// Colunas numéricas que identificam (ano_fab, ano_mod, ano_ipva_pago, numero,
// codigo...) e não são quantidade: saem sem separador de milhar ("2022", nunca "2.022").
const IDENTIFIER_NUMBER_COLUMN = /(^|_)(ano|numero|codigo)(_|$)/;

export function isIdentifierNumberColumn(column: string) {
  return IDENTIFIER_NUMBER_COLUMN.test(column);
}
