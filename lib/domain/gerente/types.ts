/**
 * Contrato das rotas /api/v1/gerente/** (aba Gerente da área do vendedor).
 * Só tipos e constantes — importável no cliente.
 */
import type { SituacaoVenda } from "@/lib/domain/vendas/situacao";
import type { CarroPainel, VendaEntradaDetalhe } from "@/lib/domain/vendedor/types";

export type PeriodoResumo = "mes" | "mes_anterior" | "90d" | "12m";

export const PERIODOS_RESUMO: PeriodoResumo[] = ["mes", "mes_anterior", "90d", "12m"];

export const PERIODO_LABEL: Record<PeriodoResumo, string> = {
  mes: "Este mês",
  mes_anterior: "Mês passado",
  "90d": "Últimos 90 dias",
  "12m": "Últimos 12 meses"
};

/** Intervalo fechado de dias (YYYY-MM-DD), no horário de Brasília. */
export type IntervaloDias = { de: string; ate: string };

export type IndicadorVendas = {
  quantidade: number;
  faturamento: number;
  /** Faturamento ÷ vendas com valor; null sem nenhuma venda com valor. */
  ticketMedio: number | null;
  /** Média de dias entre a entrada no estoque e a venda; null sem dado. */
  diasAteVender: number | null;
  entradas: number;
};

export type ResumoVendedor = { nome: string; quantidade: number; faturamento: number };

export type ResumoForma = { forma: string; label: string; quantidade: number };

export type MesVendas = { mes: string; label: string; quantidade: number; faturamento: number };

export type FaixaIdade = { faixa: "0-30" | "31-60" | "61-90" | "90+"; label: string; quantidade: number; valor: number };

export type CarroParado = {
  carroId: string;
  placa: string;
  modelo: string | null;
  preco: number | null;
  dias: number;
  coverUrl: string | null;
};

/** Grupo de repetidos (1ª palavra do modelo, 2+ disponíveis) para a tela do gerente. */
export type GrupoRepetidoResumo = {
  familia: string;
  rotulo: string;
  carros: Array<{ carroId: string; placa: string; modelo: string | null; anoMod: number | null; hodometro: number | null; preco: number | null; fotos: boolean }>;
};

export type ResumoGerente = {
  periodo: PeriodoResumo;
  intervalo: IntervaloDias;
  /** Mesmo tamanho, imediatamente antes (comparação dos indicadores). */
  intervaloAnterior: IntervaloDias;
  atual: IndicadorVendas;
  anterior: IndicadorVendas;
  estoque: {
    /** Vitrine: em estoque, à venda, disponível/novo. */
    vitrine: number;
    valorVitrine: number;
    semPreco: number;
    /** Todos os carros em estoque (inclui preparação, atenção, repasse). */
    emEstoque: number;
    repasse: number;
    reservados: number;
    aEntregar: number;
    idadeMedia: number | null;
  };
  idade: FaixaIdade[];
  parados: CarroParado[];
  /** Fotos da vitrine (carros.tirou_fotos), mais antigos primeiro. */
  fotos: { semFoto: CarroParado[]; comFoto: CarroParado[] };
  repetidos: GrupoRepetidoResumo[];
  porVendedor: ResumoVendedor[];
  porForma: ResumoForma[];
  /** 12 meses, o atual por último. */
  meses: MesVendas[];
  geradoEm: string;
};

// ------------------------------------------------------------------ movimentações

export type TipoMovimento = "todos" | "carros" | "precos" | "vendas" | "documentos" | "anuncios";

export const TIPOS_MOVIMENTO: TipoMovimento[] = ["todos", "carros", "precos", "vendas", "documentos", "anuncios"];

export const TIPO_MOVIMENTO_LABEL: Record<TipoMovimento, string> = {
  todos: "Tudo",
  carros: "Estoque",
  precos: "Preços",
  vendas: "Vendas",
  documentos: "Documentos",
  anuncios: "Anúncios"
};

export type TomMovimento = "entrada" | "preco" | "venda" | "alerta" | "neutro";

export type Movimento = {
  id: string;
  at: string;
  tabela: string;
  titulo: string;
  detalhe: string | null;
  tom: TomMovimento;
  placa: string | null;
  carroId: string | null;
  autor: string;
  sistema: boolean;
  /** Motivo gravado com a alteração (describeAudit). */
  motivo: string | null;
};

export type ListaMovimentos = { itens: Movimento[]; nextCursor: string | null };

// ------------------------------------------------------------------ ficha do veículo

export type VendaHistorico = {
  id: string;
  estadoVenda: string;
  estagio: string;
  dataVenda: string | null;
  dataEntrega: string | null;
  valorTotal: number | null;
  formaPagamento: string;
  compradorNome: string | null;
  compradorTelefone: string | null;
  vendedor: string | null;
  entradas: VendaEntradaDetalhe[];
  criadaEm: string;
};

export type PrecoHistorico = { at: string; antes: number | null; depois: number | null; autor: string; motivo: string | null };

export type FichaGerente = {
  carro: CarroPainel & {
    dataEntrada: string;
    diasEmEstoque: number | null;
    emEstoque: boolean;
    estadoVeiculo: string | null;
    estadoAnuncio: string | null;
    codigoNotaFiscal: string | null;
    temFotos: boolean;
    criadoEm: string;
    ultimaAlteracao: string;
  };
  situacao: SituacaoVenda;
  documentacao: {
    situacaoCrlv: string | null;
    envelope: string | null;
    valorCompra: number | null;
    fornecedor: string | null;
    titular: string | null;
    observacao: string | null;
  } | null;
  anuncio: { estado: string; valor: number | null; noInstagram: boolean } | null;
  vendas: VendaHistorico[];
  precos: PrecoHistorico[];
  /** Linha do tempo do veículo (auditoria, mais novas primeiro). */
  movimentos: Movimento[];
  arquivos: number;
  documentosWord: number;
};
