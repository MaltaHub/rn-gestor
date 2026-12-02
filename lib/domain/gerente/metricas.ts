/**
 * Métricas da aba Gerente — puro (sem banco). O serviço junta os fatos
 * (vendas concluídas + finalizados, carros em estoque) e esta função conta.
 *
 * Datas são dias `YYYY-MM-DD` do horário de Brasília, tratados pelos
 * componentes (nunca `new Date("YYYY-MM-DD")` lido em hora local: volta um dia).
 */
import type {
  CarroParado,
  FaixaIdade,
  IndicadorVendas,
  IntervaloDias,
  MesVendas,
  PeriodoResumo,
  ResumoForma,
  ResumoGerente,
  ResumoVendedor
} from "@/lib/domain/gerente/types";

export type VendaFato = {
  /** Dia da venda. */
  data: string;
  valor: number | null;
  vendedor: string | null;
  forma: string | null;
  /** Dia em que o carro entrou no estoque (tempo até vender). */
  dataEntrada: string | null;
};

export type CarroEstoqueFato = {
  id: string;
  placa: string;
  modelo: string | null;
  preco: number | null;
  dataEntrada: string | null;
  coverUrl: string | null;
  /** Na vitrine (em estoque, à venda, disponível/novo). */
  vitrine: boolean;
  repasse: boolean;
  /** carros.tirou_fotos */
  fotos: boolean;
};

export type ResumoInput = {
  hoje: string;
  periodo: PeriodoResumo;
  vendas: VendaFato[];
  carrosEstoque: CarroEstoqueFato[];
  /** Dias de entrada de TODOS os carros (estoque atual, vendidos e finalizados). */
  entradas: string[];
  reservados: number;
  aEntregar: number;
  geradoEm: string;
};

const DIA = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_DIA = 86_400_000;
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export const FORMA_LABEL: Record<string, string> = {
  financiamento: "Financiamento",
  a_vista_pix: "À vista / PIX",
  cartao_credito: "Cartão de crédito",
  consorcio: "Consórcio"
};

/** Hoje em Brasília (UTC−3, sem horário de verão desde 2019). */
export function hojeBrasilia(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Dia (YYYY-MM-DD) → número de dias desde a época; null se não for um dia. */
function diaNumero(value: string | null | undefined): number | null {
  const match = value ? DIA.exec(value) : null;
  if (!match) return null;
  return Math.round(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_DIA);
}

function numeroDia(numero: number): string {
  return new Date(numero * MS_DIA).toISOString().slice(0, 10);
}

function partes(dia: string): { ano: number; mes: number; dia: number } {
  const match = DIA.exec(dia);
  if (!match) throw new Error(`Dia inválido: ${dia}`);
  return { ano: Number(match[1]), mes: Number(match[2]), dia: Number(match[3]) };
}

function diaDe(ano: number, mes: number, dia: number): string {
  // Date.UTC normaliza mês 0/13 (vira o ano vizinho).
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
}

function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function diasEntre(de: string | null | undefined, ate: string | null | undefined): number | null {
  const a = diaNumero(de);
  const b = diaNumero(ate);
  return a == null || b == null ? null : b - a;
}

/**
 * Intervalo do período e o de comparação. "Este mês" compara com os MESMOS
 * dias do mês passado (1º até o dia de hoje), não com o mês passado inteiro.
 */
export function intervalosDoPeriodo(periodo: PeriodoResumo, hoje: string): { atual: IntervaloDias; anterior: IntervaloDias } {
  const h = partes(hoje);
  if (periodo === "mes" || periodo === "mes_anterior") {
    const base = periodo === "mes" ? { ano: h.ano, mes: h.mes } : partes(diaDe(h.ano, h.mes - 1, 1));
    const anteriorBase = partes(diaDe(base.ano, base.mes - 1, 1));
    if (periodo === "mes") {
      const fimAnterior = Math.min(h.dia, diasNoMes(anteriorBase.ano, anteriorBase.mes));
      return {
        atual: { de: diaDe(base.ano, base.mes, 1), ate: hoje },
        anterior: { de: diaDe(anteriorBase.ano, anteriorBase.mes, 1), ate: diaDe(anteriorBase.ano, anteriorBase.mes, fimAnterior) }
      };
    }
    return {
      atual: { de: diaDe(base.ano, base.mes, 1), ate: diaDe(base.ano, base.mes, diasNoMes(base.ano, base.mes)) },
      anterior: {
        de: diaDe(anteriorBase.ano, anteriorBase.mes, 1),
        ate: diaDe(anteriorBase.ano, anteriorBase.mes, diasNoMes(anteriorBase.ano, anteriorBase.mes))
      }
    };
  }
  const tamanho = periodo === "90d" ? 90 : 365;
  const fim = diaNumero(hoje)!;
  return {
    atual: { de: numeroDia(fim - tamanho + 1), ate: hoje },
    anterior: { de: numeroDia(fim - 2 * tamanho + 1), ate: numeroDia(fim - tamanho) }
  };
}

function dentro(dia: string | null | undefined, intervalo: IntervaloDias): boolean {
  const n = diaNumero(dia);
  return n != null && n >= diaNumero(intervalo.de)! && n <= diaNumero(intervalo.ate)!;
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return Math.round(valores.reduce((soma, v) => soma + v, 0) / valores.length);
}

function indicador(vendas: VendaFato[], entradas: string[], intervalo: IntervaloDias): IndicadorVendas {
  const doPeriodo = vendas.filter((venda) => dentro(venda.data, intervalo));
  const comValor = doPeriodo.filter((venda) => venda.valor != null && Number.isFinite(venda.valor));
  const faturamento = comValor.reduce((soma, venda) => soma + (venda.valor ?? 0), 0);
  const dias = doPeriodo
    .map((venda) => diasEntre(venda.dataEntrada, venda.data))
    .filter((valor): valor is number => valor != null && valor >= 0);
  return {
    quantidade: doPeriodo.length,
    faturamento,
    ticketMedio: comValor.length > 0 ? Math.round(faturamento / comValor.length) : null,
    diasAteVender: media(dias),
    entradas: entradas.filter((dia) => dentro(dia, intervalo)).length
  };
}

const FAIXAS: Array<{ faixa: FaixaIdade["faixa"]; label: string; ate: number }> = [
  { faixa: "0-30", label: "Até 30 dias", ate: 30 },
  { faixa: "31-60", label: "31 a 60 dias", ate: 60 },
  { faixa: "61-90", label: "61 a 90 dias", ate: 90 },
  { faixa: "90+", label: "Mais de 90 dias", ate: Number.POSITIVE_INFINITY }
];

export function faixaDaIdade(dias: number): FaixaIdade["faixa"] {
  return FAIXAS.find((faixa) => dias <= faixa.ate)!.faixa;
}

export function mesesAte(hoje: string, quantidade = 12): Array<{ mes: string; label: string }> {
  const h = partes(hoje);
  return Array.from({ length: quantidade }, (_, index) => {
    const p = partes(diaDe(h.ano, h.mes - (quantidade - 1 - index), 1));
    return { mes: `${p.ano}-${String(p.mes).padStart(2, "0")}`, label: `${MESES_CURTOS[p.mes - 1]}/${String(p.ano).slice(2)}` };
  });
}

export function calcularResumo(input: ResumoInput): ResumoGerente {
  const { atual, anterior } = intervalosDoPeriodo(input.periodo, input.hoje);

  const vitrine = input.carrosEstoque.filter((carro) => carro.vitrine);
  const comIdade = vitrine.map((carro) => ({ carro, dias: Math.max(0, diasEntre(carro.dataEntrada, input.hoje) ?? 0) }));

  const idade: FaixaIdade[] = FAIXAS.map(({ faixa, label }) => {
    const daFaixa = comIdade.filter((item) => faixaDaIdade(item.dias) === faixa);
    return { faixa, label, quantidade: daFaixa.length, valor: daFaixa.reduce((soma, item) => soma + (item.carro.preco ?? 0), 0) };
  });

  const paraParado = ({ carro, dias }: { carro: CarroEstoqueFato; dias: number }): CarroParado => ({
    carroId: carro.id,
    placa: carro.placa,
    modelo: carro.modelo,
    preco: carro.preco,
    dias,
    coverUrl: carro.coverUrl
  });
  const maisAntigos = [...comIdade].sort((a, b) => b.dias - a.dias || a.carro.placa.localeCompare(b.carro.placa));

  const parados: CarroParado[] = maisAntigos.slice(0, 8).map(paraParado);
  const semFoto = maisAntigos.filter((item) => !item.carro.fotos).map(paraParado);
  const comFoto = maisAntigos.filter((item) => item.carro.fotos).map(paraParado);

  const doPeriodo = input.vendas.filter((venda) => dentro(venda.data, atual));

  const vendedores = new Map<string, ResumoVendedor>();
  for (const venda of doPeriodo) {
    const nome = venda.vendedor?.trim() || "Sem vendedor";
    const item = vendedores.get(nome) ?? { nome, quantidade: 0, faturamento: 0 };
    item.quantidade += 1;
    item.faturamento += venda.valor ?? 0;
    vendedores.set(nome, item);
  }

  const formas = new Map<string, ResumoForma>();
  for (const venda of doPeriodo) {
    const forma = venda.forma?.trim() || "nao_informado";
    const item = formas.get(forma) ?? { forma, label: FORMA_LABEL[forma] ?? (forma === "nao_informado" ? "Não informado" : forma), quantidade: 0 };
    item.quantidade += 1;
    formas.set(forma, item);
  }

  const meses: MesVendas[] = mesesAte(input.hoje).map(({ mes, label }) => {
    const doMes = input.vendas.filter((venda) => venda.data.startsWith(mes));
    return { mes, label, quantidade: doMes.length, faturamento: doMes.reduce((soma, venda) => soma + (venda.valor ?? 0), 0) };
  });

  return {
    periodo: input.periodo,
    intervalo: atual,
    intervaloAnterior: anterior,
    atual: indicador(input.vendas, input.entradas, atual),
    anterior: indicador(input.vendas, input.entradas, anterior),
    estoque: {
      vitrine: vitrine.length,
      valorVitrine: vitrine.reduce((soma, carro) => soma + (carro.preco ?? 0), 0),
      semPreco: vitrine.filter((carro) => carro.preco == null).length,
      emEstoque: input.carrosEstoque.length,
      repasse: input.carrosEstoque.filter((carro) => carro.repasse).length,
      reservados: input.reservados,
      aEntregar: input.aEntregar,
      idadeMedia: media(comIdade.map((item) => item.dias))
    },
    idade,
    parados,
    fotos: { semFoto, comFoto },
    repetidos: [],
    porVendedor: Array.from(vendedores.values()).sort(
      (a, b) => b.quantidade - a.quantidade || b.faturamento - a.faturamento || a.nome.localeCompare(b.nome, "pt-BR")
    ),
    porForma: Array.from(formas.values()).sort((a, b) => b.quantidade - a.quantidade || a.label.localeCompare(b.label, "pt-BR")),
    meses,
    geradoEm: input.geradoEm
  };
}
