import { z } from "zod";
import { ENVELOPE_ITEMS } from "@/lib/domain/controle-envelopes/service";

/**
 * Contrato do assistente do /vendedor. O fluxo é do CÓDIGO, não da IA:
 *   texto → Pedido (a IA só traduz) → veículo achado no estoque → proposta "de → para"
 *   → a pessoa confirma → Ação validada e gravada pelos serviços de sempre.
 * Sem estado no servidor: cada opção ou proposta leva o que falta para o próximo passo.
 */
export const CAMPOS_ASSISTENTE = ["preco", "km", "local", "chave_reserva", "manual", "ipva_pago"] as const;
export type CampoAssistente = (typeof CAMPOS_ASSISTENTE)[number];

export const ALVOS_PRECO = ["tabela", "anuncio", "ambos"] as const;
export type AlvoPreco = (typeof ALVOS_PRECO)[number];

export const PENDENCIAS = ["preco_anuncio", "fotos", "envelope"] as const;
export type TipoPendencia = (typeof PENDENCIAS)[number];

/** O que pode ser pedido para baixar ou compartilhar. "todos" = a pasta de documentos. */
export const DOCUMENTOS = ["todos", "crlv", "nota_entrada", "nota_saida", "pericia", "procuracao", "fotos", "catalogo"] as const;
export type DocumentoPedido = (typeof DOCUMENTOS)[number];

const textoOuNull = (max: number) => z.string().trim().max(max).nullable();

/** O que a pessoa disse para ACHAR o veículo. */
export const descricaoVeiculoSchema = z.object({
  placa: textoOuNull(12),
  modelo: textoOuNull(60),
  cor: textoOuNull(30),
  ano: z.number().int().nullable(),
  km: z.number().nonnegative().nullable(),
  preco: z.number().nonnegative().nullable()
});
export type DescricaoVeiculo = z.infer<typeof descricaoVeiculoSchema>;

/** Alterações num pedido só: mais que isto, a pessoa divide. */
export const MAX_LOTE = 20;

/** Um dado a mudar num veículo, ou em todos os que baterem com a descrição. */
export const itemPedidoSchema = z.object({
  veiculo: descricaoVeiculoSchema,
  carroId: z.string().uuid().nullable(),
  todos: z.boolean(),
  campo: z.enum(CAMPOS_ASSISTENTE).nullable(),
  valor: z.union([z.number(), z.string().trim().max(60), z.boolean()]).nullable(),
  alvoPreco: z.enum(ALVOS_PRECO).nullable()
});
export type ItemPedido = z.infer<typeof itemPedidoSchema>;

export const pedidoSchema = z.object({
  acao: z.enum(["alterar", "confirmar_pendencia", "registrar_envelope", "pendencias", "documentos", "ajuda", "varios"]),
  veiculo: descricaoVeiculoSchema,
  /** Veículo já escolhido pela pessoa (vence a descrição). */
  carroId: z.string().uuid().nullable(),
  campo: z.enum(CAMPOS_ASSISTENTE).nullable(),
  valor: z.union([z.number(), z.string().trim().max(60), z.boolean()]).nullable(),
  alvoPreco: z.enum(ALVOS_PRECO).nullable(),
  pendencia: z.enum(PENDENCIAS).nullable(),
  itemEnvelope: z.enum(ENVELOPE_ITEMS).nullable(),
  /** default: aparelho com a versão anterior do app aberta não manda o campo. */
  documento: z.enum(DOCUMENTOS).nullable().default(null),
  observacao: textoOuNull(300),
  /** "varios": as alterações do lote (vazio = mistura que não se faz de uma vez). */
  itens: z.array(itemPedidoSchema).max(MAX_LOTE * 2).default([]),
  /** O que foi digitado: vira o motivo na auditoria. */
  texto: z.string().trim().max(300)
});
export type Pedido = z.infer<typeof pedidoSchema>;

const base = { carroId: z.string().uuid(), motivo: z.string().trim().max(300) };
const precoOuNull = z.number().nullable();

/** O que pode ser gravado. Lista fechada: nada fora dela existe para o assistente. */
export const acaoSchema = z.discriminatedUnion("tipo", [
  z.object({
    ...base,
    tipo: z.literal("preco"),
    alvo: z.enum(ALVOS_PRECO),
    para: z.number().positive(),
    /** O que a pessoa viu: se mudou no meio, a confirmação é recusada. */
    de: z.object({ tabela: precoOuNull, anuncio: precoOuNull })
  }),
  z.object({ ...base, tipo: z.literal("km"), para: z.number().int().nonnegative(), de: z.number().nullable() }),
  z.object({ ...base, tipo: z.literal("local"), para: z.string().trim().min(1).max(60), de: z.string().nullable() }),
  z.object({ ...base, tipo: z.literal("chave_reserva"), para: z.boolean(), de: z.boolean().nullable() }),
  z.object({ ...base, tipo: z.literal("manual"), para: z.boolean(), de: z.boolean().nullable() }),
  z.object({ ...base, tipo: z.literal("ipva_pago"), para: z.number().int() }),
  z.object({ ...base, tipo: z.literal("pendencia_preco"), anuncioId: z.string().uuid(), para: precoOuNull }),
  z.object({ ...base, tipo: z.literal("pendencia_fotos") }),
  z.object({ ...base, tipo: z.literal("pendencia_envelope"), item: z.enum(ENVELOPE_ITEMS) }),
  z.object({ ...base, tipo: z.literal("registro_envelope"), item: z.enum(ENVELOPE_ITEMS), observacao: z.string().trim().min(1).max(300) })
]);
export type AcaoAssistente = z.infer<typeof acaoSchema>;

/** O que dá para desconfirmar (ver `desfazer.ts`). Nenhum valor vem daqui. */
export const desfazerSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("pendencia_preco"), carroId: z.string().uuid(), anuncioId: z.string().uuid() }),
  z.object({ tipo: z.literal("pendencia_envelope"), carroId: z.string().uuid(), item: z.enum(ENVELOPE_ITEMS) })
]);
export type DesfazerPendencia = z.infer<typeof desfazerSchema>;

export type VeiculoResumo = { carroId: string; placa: string; titulo: string; detalhe: string };

export type OpcaoAssistente = { label: string; detalhe: string | null; pedido: Pedido };

export type LinhaProposta = { rotulo: string; de: string; para: string };

/** Motivo registrado para o preço que está valendo (tabela ou anúncio). */
export type ContextoPreco = { onde: "Tabela" | "Anúncio"; texto: string; autor: string | null; quando: string };

export type ArquivoAssistente = { id: string; nome: string; rotulo: string; abrirUrl: string | null; baixarUrl: string | null };

/** `url` é caminho do site: o navegador completa com o endereço em que está. */
export type LinkAssistente = { rotulo: string; detalhe: string | null; url: string; compartilhavel: boolean };

export type PendenciasAssistente = {
  precos: Array<{ veiculo: VeiculoResumo; anuncioId: string; de: number | null; para: number | null; contextos: ContextoPreco[] }>;
  fotos: Array<{ veiculo: VeiculoResumo }>;
  envelopes: Array<{
    veiculo: VeiculoResumo;
    item: (typeof ENVELOPE_ITEMS)[number];
    itemLabel: string;
    situacao: string;
    desde: string;
    usuario: string | null;
  }>;
};

export type PropostaAssistente = {
  tipo: "proposta";
  texto: string;
  veiculo: VeiculoResumo;
  linhas: LinhaProposta[];
  avisos: string[];
  /** Por que os preços divergem, quando foi registrado. */
  contextos?: ContextoPreco[];
  /** Rótulo do botão que confirma. */
  confirmar: string;
  acao: AcaoAssistente;
};

export type RespostaAssistente =
  /** semPedido: não virou pedido novo, então o que está em aberto na conversa continua valendo. */
  | { tipo: "mensagem"; texto: string; semPedido?: boolean }
  | { tipo: "lote"; texto: string; itens: PropostaAssistente[]; avisos: string[]; confirmar: string }
  | { tipo: "escolher"; texto: string; opcoes: OpcaoAssistente[] }
  | { tipo: "pendencias"; texto: string; pendencias: PendenciasAssistente }
  | { tipo: "arquivos"; titulo: string; texto: string; arquivos: ArquivoAssistente[]; fotos: ArquivoAssistente[]; links: LinkAssistente[] }
  | PropostaAssistente;

export type EstadoAssistente = { iaDisponivel: boolean; podeAlterarVeiculo: boolean; pendencias: PendenciasAssistente };

export type ResultadoAssistente = {
  texto: string;
  /** Lembrete do que ficou pendente depois da gravação (ex.: anúncio com o preço antigo). */
  proximo: RespostaAssistente | null;
  /** Pendência confirmada que dá para desconfirmar. */
  desfazer?: DesfazerPendencia;
  /** Não gravou: está com o administrador. */
  retido?: boolean;
  /** Gravou só uma parte; o texto diz o que faltou. */
  parcial?: boolean;
};
