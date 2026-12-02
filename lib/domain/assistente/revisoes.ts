import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import { MOTIVOS_REVISAO, ROTULO_MOTIVO, type MotivoRevisao } from "@/lib/domain/assistente/seguranca";
import { acaoSchema, type PropostaAssistente } from "@/lib/domain/assistente/tipos";
import type { PushMensagem } from "@/lib/domain/push/eventos";
import { enviarParaVendedores, pushConfigurado } from "@/lib/domain/push/service";
import type { Database, Json } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

export const VALIDADE_MS = 24 * 60 * 60 * 1000;
const MAX_DECIDIDAS = 20;
/** Uma notificação de manipulação por pessoa a cada 10 minutos: insistir não vira enxurrada. */
const SILENCIO_MS = 10 * 60 * 1000;

const itemSchema = z.object({
  veiculo: z.object({ carroId: z.string(), placa: z.string(), titulo: z.string(), detalhe: z.string() }),
  linhas: z.array(z.object({ rotulo: z.string(), de: z.string(), para: z.string() })),
  acao: acaoSchema
});
export type ItemRevisao = z.infer<typeof itemSchema>;

/** Um item por alteração. O formato antigo (a proposta solta, de um veículo) vira lista de um. */
const propostaSchema = z.union([
  z.object({ itens: z.array(itemSchema).min(1) }).transform(({ itens }) => itens),
  itemSchema.transform((item) => [item])
]);

/** "ABC1D23" ou "3 veículos". */
export function rotuloDosItens(itens: Array<Pick<ItemRevisao, "veiculo">>): string {
  const placas = Array.from(new Set(itens.map((item) => item.veiculo.placa)));
  return placas.length === 1 ? placas[0] : `${placas.length} veículos`;
}

export type SituacaoRevisao = "PENDENTE" | "APROVADA" | "RECUSADA" | "EXPIRADA";

export type RevisaoAssistente = {
  id: string;
  criadoEm: string;
  texto: string;
  motivos: MotivoRevisao[];
  situacao: SituacaoRevisao;
  solicitante: string | null;
  decisor: string | null;
  decididoEm: string | null;
  /** Vazio = tentativa de manipulação (não há o que aprovar). */
  itens: Array<Pick<ItemRevisao, "veiculo" | "linhas">>;
};

type RevisaoRow = Database["public"]["Tables"]["assistente_revisoes"]["Row"];
type Pessoa = { nome: string; auth_user_id: string | null } | null;
type RevisaoComPessoas = RevisaoRow & { solicitante: Pessoa; decisor: Pessoa };

const SELECT =
  "*, solicitante:usuarios_acesso!assistente_revisoes_usuario_id_fkey(nome, auth_user_id), decisor:usuarios_acesso!assistente_revisoes_decidido_por_fkey(nome, auth_user_id)";

function falha(codigo: string, mensagem: string, error: unknown): never {
  console.error(`[${codigo}]`, { error });
  throw new ApiHttpError(500, codigo, mensagem);
}

const desde = (ms: number) => new Date(Date.now() - ms).toISOString();

export function lerProposta(valor: Json | null): ItemRevisao[] {
  const lida = propostaSchema.safeParse(valor);
  return lida.success ? lida.data : [];
}

function toRevisao(row: RevisaoComPessoas): RevisaoAssistente {
  return {
    id: row.id,
    criadoEm: row.criado_em,
    texto: row.texto,
    motivos: MOTIVOS_REVISAO.filter((motivo) => row.motivos.includes(motivo)),
    situacao: row.situacao as SituacaoRevisao,
    solicitante: row.solicitante?.nome ?? null,
    decisor: row.decisor?.nome ?? null,
    decididoEm: row.decidido_em,
    itens: lerProposta(row.proposta).map(({ veiculo, linhas }) => ({ veiculo, linhas }))
  };
}

/** Aviso é acessório: sem push configurado ou com o serviço fora, o registro continua no painel. */
async function avisar(supabase: DomainSupabase, mensagem: PushMensagem, alvo: { usuarioId?: string; cargo?: "ADMINISTRADOR" }) {
  if (!pushConfigurado()) return;
  try {
    await enviarParaVendedores(supabase, mensagem, alvo);
  } catch (error) {
    console.error("[REVISAO_AVISO_FAILED]", { error });
  }
}

/** Manipulação: nasce RECUSADA (não há o que aprovar) e o administrador é avisado. */
export async function registrarTentativa(supabase: DomainSupabase, actor: ActorContext, texto: string): Promise<void> {
  let repetida = false;
  if (actor.userId) {
    const { count } = await supabase
      .from("assistente_revisoes")
      .select("id", { count: "exact", head: true })
      .eq("usuario_id", actor.userId)
      .contains("motivos", ["MANIPULACAO"])
      .gte("criado_em", desde(SILENCIO_MS));
    repetida = (count ?? 0) > 0;
  }
  const { error } = await supabase.from("assistente_revisoes").insert({
    usuario_id: actor.userId,
    texto: texto.slice(0, 300),
    motivos: ["MANIPULACAO"],
    situacao: "RECUSADA",
    decidido_em: new Date().toISOString()
  });
  if (error) {
    // A recusa já aconteceu: falha ao registrar não pode virar sucesso nem erro para quem tentou.
    console.error("[REVISAO_REGISTRO_FAILED]", { error });
    return;
  }
  if (repetida) return;
  await avisar(
    supabase,
    { title: ROTULO_MOTIVO.MANIPULACAO, body: `${actor.userName}: pedido recusado.`, url: "/admin/painel", tag: "revisao-manipulacao" },
    { cargo: "ADMINISTRADOR" }
  );
}

export async function pendentesDoUsuario(supabase: DomainSupabase, usuarioId: string): Promise<ItemRevisao[][]> {
  const { data, error } = await supabase
    .from("assistente_revisoes")
    .select("proposta")
    .eq("usuario_id", usuarioId)
    .eq("situacao", "PENDENTE")
    .gte("criado_em", desde(VALIDADE_MS));
  if (error) falha("REVISAO_READ_FAILED", "Falha ao consultar as aprovações.", error);
  return (data ?? []).map((row) => lerProposta(row.proposta));
}

export async function registrarRevisao(
  supabase: DomainSupabase,
  actor: ActorContext,
  dados: { texto: string; motivos: MotivoRevisao[]; itens: PropostaAssistente[] }
): Promise<void> {
  const { data, error } = await supabase
    .from("assistente_revisoes")
    .insert({
      usuario_id: actor.userId,
      texto: dados.texto.slice(0, 300),
      motivos: dados.motivos,
      proposta: { itens: dados.itens } as unknown as Json
    })
    .select("id")
    .single();
  if (error) falha("REVISAO_WRITE_FAILED", "Falha ao enviar para o administrador.", error);
  await avisar(
    supabase,
    {
      title: `Pedido para aprovar: ${rotuloDosItens(dados.itens)}`,
      body: `${actor.userName} · ${dados.motivos.map((motivo) => ROTULO_MOTIVO[motivo]).join(" e ")}`,
      url: "/admin/painel",
      tag: `revisao-${data.id}`
    },
    { cargo: "ADMINISTRADOR" }
  );
}

/** Pendentes primeiro; as decididas, só as mais recentes. O que passou de 24 h vira EXPIRADA aqui. */
export async function listarRevisoes(supabase: DomainSupabase): Promise<RevisaoAssistente[]> {
  const { error: expirarError } = await supabase
    .from("assistente_revisoes")
    .update({ situacao: "EXPIRADA" })
    .eq("situacao", "PENDENTE")
    .lt("criado_em", desde(VALIDADE_MS));
  if (expirarError) falha("REVISAO_EXPIRE_FAILED", "Falha ao consultar as aprovações.", expirarError);

  const consulta = () => supabase.from("assistente_revisoes").select(SELECT).order("criado_em", { ascending: false });
  const [pendentes, decididas] = await Promise.all([
    consulta().eq("situacao", "PENDENTE").limit(100),
    consulta().neq("situacao", "PENDENTE").limit(MAX_DECIDIDAS)
  ]);
  if (pendentes.error) falha("REVISAO_READ_FAILED", "Falha ao consultar as aprovações.", pendentes.error);
  if (decididas.error) falha("REVISAO_READ_FAILED", "Falha ao consultar as aprovações.", decididas.error);
  return [...(pendentes.data as unknown as RevisaoComPessoas[]), ...(decididas.data as unknown as RevisaoComPessoas[])].map(toRevisao);
}

/** Decide UMA vez: dois toques (ou dois administradores) não executam o pedido duas vezes. */
export async function reivindicarRevisao(
  supabase: DomainSupabase,
  actor: ActorContext,
  id: string,
  situacao: "APROVADA" | "RECUSADA"
): Promise<{ itens: ItemRevisao[]; solicitante: Pessoa; usuarioId: string | null }> {
  const { data, error } = await supabase
    .from("assistente_revisoes")
    .update({ situacao, decidido_por: actor.userId, decidido_em: new Date().toISOString() })
    .eq("id", id)
    .eq("situacao", "PENDENTE")
    .gte("criado_em", desde(VALIDADE_MS))
    .select(SELECT)
    .maybeSingle();
  if (error) falha("REVISAO_WRITE_FAILED", "Falha ao registrar a decisão.", error);
  if (!data) throw new ApiHttpError(409, "REVISAO_ENCERRADA", "Esse pedido já foi decidido ou passou de 24 horas.");
  const row = data as unknown as RevisaoComPessoas;
  return { itens: lerProposta(row.proposta), solicitante: row.solicitante, usuarioId: row.usuario_id };
}

/** A execução falhou depois do "aprovar": volta a ficar pendente. */
export async function devolverRevisao(supabase: DomainSupabase, id: string): Promise<void> {
  const { error } = await supabase
    .from("assistente_revisoes")
    .update({ situacao: "PENDENTE", decidido_por: null, decidido_em: null })
    .eq("id", id)
    .eq("situacao", "APROVADA");
  if (error) console.error("[REVISAO_DEVOLVER_FAILED]", { id, error });
}

const DECISAO = {
  aprovada: { title: "Pedido aprovado", texto: "o administrador aprovou e já está gravado." },
  parcial: { title: "Pedido aprovado em parte", texto: "o administrador aprovou, mas parte não foi gravada (o valor mudou). Confira os veículos." },
  recusada: { title: "Pedido recusado", texto: "o administrador recusou; nada foi alterado." }
};

export async function avisarSolicitante(
  supabase: DomainSupabase,
  usuarioId: string | null,
  decisao: keyof typeof DECISAO,
  rotulo: string | null
): Promise<void> {
  if (!usuarioId) return;
  await avisar(
    supabase,
    {
      title: DECISAO[decisao].title,
      body: `${rotulo ?? "Pedido"}: ${DECISAO[decisao].texto}`,
      url: "/vendedor",
      tag: "revisao-decisao"
    },
    { usuarioId }
  );
}
