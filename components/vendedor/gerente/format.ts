const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const BRL_CURTO = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const NUM = new Intl.NumberFormat("pt-BR");

export function dinheiro(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : BRL.format(value);
}

/** R$ 1,2 mi / R$ 950 mil — eixos e rótulos de gráfico. */
export function dinheiroCurto(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : BRL_CURTO.format(value);
}

export function numero(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : NUM.format(value);
}

/** YYYY-MM-DD → dd/mm/aaaa pelos componentes (sem Date: não volta um dia). */
export function dia(value: string | null | undefined): string {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
}

export function momento(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function hora(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** "Hoje", "Ontem" ou a data — cabeçalho dos grupos do feed (fuso do aparelho). */
export function rotuloDoDia(value: string, agora: Date = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const chave = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  if (chave(date) === chave(agora)) return "Hoje";
  if (chave(date) === chave(ontem)) return "Ontem";
  return date.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function dias(value: number | null | undefined): string {
  if (value == null) return "—";
  return value === 1 ? "1 dia" : `${numero(value)} dias`;
}

/** Topo "redondo" do eixo (1, 2, 2,5, 5 × 10^n). */
export function topoDoEixo(maximo: number): number {
  if (maximo <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(maximo));
  const passo = [1, 2, 2.5, 5, 10].find((fator) => fator * potencia >= maximo) ?? 10;
  return passo * potencia;
}
