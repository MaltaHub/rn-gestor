import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { describeAudit } from "@/lib/api/audit-context";
import { type ActorContext, requireRole } from "@/lib/api/auth";
import { ApiHttpError, databaseRuleMessage } from "@/lib/api/errors";
import { guardadoLabel } from "@/lib/domain/controle-envelopes/rotulos";
import type { Database } from "@/lib/supabase/database.types";

type Supabase = SupabaseClient<Database>;

/**
 * Controle de envelopes em PILHA: cada linha e um registro explicado na observacao
 * (status com_usuario; o usuario e so quem registrou) ou "guardado" (no_envelope). Vale a
 * linha mais recente de cada veiculo + item (view controle_envelopes_atual).
 * Mudar de posse = empilhar uma linha nova; nada e "fechado".
 */
export const ENVELOPE_ITEMS = ["envelope", "chave_reserva", "procuracao"] as const;
export type EnvelopeItem = (typeof ENVELOPE_ITEMS)[number];

export const ENVELOPE_POSSES = ["com_usuario", "no_envelope"] as const;
export type EnvelopePosse = (typeof ENVELOPE_POSSES)[number];

export const ENVELOPE_ITEM_LABEL: Record<EnvelopeItem, string> = {
  envelope: "Envelope",
  chave_reserva: "Chave reserva",
  procuracao: "Procuração"
};

const SELECT_COLUMNS = "id,carro_id,item,status,usuario_auth_user_id,observacao,retirado_em,created_at,updated_at";

export type EnvelopeRow = {
  id: string;
  carro_id: string;
  item: string;
  status: string;
  usuario_auth_user_id: string | null;
  observacao: string | null;
  retirado_em: string;
  created_at: string;
  updated_at: string;
  /** Nome de quem registrou (resolvido no servidor; todo papel ve). */
  usuario_nome: string | null;
};

const isoDateTime = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "data invalida (use ISO 8601).");

export const registrarPosseSchema = z
  .object({
    carro_id: z.string().uuid("carro_id invalido."),
    item: z.enum(ENVELOPE_ITEMS),
    // Sem posse = registro explicado na observacao (compat. com o cliente antigo).
    posse: z.enum(ENVELOPE_POSSES).default("com_usuario"),
    observacao: z.string().trim().max(500).optional().nullable(),
    // overrides ADM: quem registrou / hora retroativa
    usuario_auth_user_id: z.string().uuid().optional().nullable(),
    retirado_em: isoDateTime.optional().nullable()
  })
  .refine((input) => input.posse === "no_envelope" || Boolean(input.observacao), {
    path: ["observacao"],
    message: "Explique o registro na observacao."
  });

export type RegistrarPosseInput = z.infer<typeof registrarPosseSchema>;

export const noEnvelopeSchema = z.object({
  // override ADM: data/hora retroativa (aceita o nome antigo devolvido_em)
  retirado_em: isoDateTime.optional().nullable(),
  devolvido_em: isoDateTime.optional().nullable()
});

export type NoEnvelopeInput = z.infer<typeof noEnvelopeSchema>;

export const atualizarEnvelopeSchema = z
  .object({
    item: z.enum(ENVELOPE_ITEMS).optional(),
    status: z.enum(ENVELOPE_POSSES).optional(),
    usuario_auth_user_id: z.string().uuid().nullable().optional(),
    observacao: z.string().trim().max(500).nullable().optional(),
    retirado_em: isoDateTime.optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, "Nada para atualizar.");

export type AtualizarEnvelopeInput = z.infer<typeof atualizarEnvelopeSchema>;

type RawRow = Omit<EnvelopeRow, "usuario_nome">;

function logAndThrow(code: string, message: string, error: unknown): never {
  console.error(`[${code}]`, { error });
  throw new ApiHttpError(500, code, message);
}

/** Nome de quem fez cada registro. */
async function withUserNames(supabase: Supabase, rows: RawRow[]): Promise<EnvelopeRow[]> {
  const ids = Array.from(new Set(rows.map((row) => row.usuario_auth_user_id).filter((id): id is string => Boolean(id))));
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data, error } = await supabase.from("usuarios_acesso").select("auth_user_id,nome,email").in("auth_user_id", ids);
    if (error) logAndThrow("ENVELOPE_USERS_FAILED", "Falha ao carregar os nomes dos usuarios.", error);
    for (const user of data ?? []) {
      if (user.auth_user_id) names.set(user.auth_user_id, user.nome || user.email || "Usuário");
    }
  }
  return rows.map((row) => ({
    ...row,
    usuario_nome: row.usuario_auth_user_id ? names.get(row.usuario_auth_user_id) ?? null : null
  }));
}

function asRawRows(rows: Array<Partial<Record<keyof RawRow, string | null>>> | null): RawRow[] {
  return (rows ?? []).filter((row): row is RawRow => Boolean(row.id && row.carro_id && row.item && row.status && row.retirado_em));
}

/** Estado atual de cada item do veiculo (uma linha por item). */
export async function listEstadoAtualByCarro(supabase: Supabase, carroId: string) {
  const { data, error } = await supabase
    .from("controle_envelopes_atual")
    .select(SELECT_COLUMNS)
    .eq("carro_id", carroId)
    .order("item", { ascending: true });
  if (error) logAndThrow("ENVELOPE_LIST_FAILED", "Falha ao consultar os envelopes.", error);
  return withUserNames(supabase, asRawRows(data));
}

/** Pilha completa do veiculo, da posse mais recente para a mais antiga. */
export async function listHistoricoByCarro(supabase: Supabase, carroId: string) {
  const { data, error } = await supabase
    .from("controle_envelopes")
    .select(SELECT_COLUMNS)
    .eq("carro_id", carroId)
    .order("retirado_em", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) logAndThrow("ENVELOPE_LIST_FAILED", "Falha ao consultar o historico.", error);
  return withUserNames(supabase, asRawRows(data));
}

/** Itens fora do envelope em qualquer veiculo, do mais recente para o mais antigo. */
export async function listEnvelopesRecentes(supabase: Supabase, limit = 20) {
  const { data, error } = await supabase
    .from("controle_envelopes_atual")
    .select(SELECT_COLUMNS)
    .eq("status", "com_usuario")
    .order("retirado_em", { ascending: false })
    .limit(limit);
  if (error) logAndThrow("ENVELOPE_LIST_FAILED", "Falha ao consultar pendencias recentes.", error);
  return withUserNames(supabase, asRawRows(data));
}

/** Itens fora do envelope em todos os veiculos — aciona o selo do atalho. */
export async function contarEnvelopesAbertos(supabase: Supabase) {
  const { count, error } = await supabase
    .from("controle_envelopes_atual")
    .select("id", { count: "exact", head: true })
    .eq("status", "com_usuario");
  if (error) logAndThrow("ENVELOPE_COUNT_FAILED", "Falha ao contar envelopes fora do envelope.", error);
  return count ?? 0;
}

/** Procuracao so entra para veiculo com CRLV em PROCURACAO (ou que ja tem procuracao na pilha). */
export async function procuracaoDisponivel(supabase: Supabase, carroId: string) {
  const [documento, pilha] = await Promise.all([
    supabase.from("documentos").select("estado_transferencia").eq("carro_id", carroId).maybeSingle(),
    supabase
      .from("controle_envelopes")
      .select("id", { count: "exact", head: true })
      .eq("carro_id", carroId)
      .eq("item", "procuracao")
  ]);
  if (documento.error) logAndThrow("ENVELOPE_READ_FAILED", "Falha ao ler o CRLV do veiculo.", documento.error);
  if (pilha.error) logAndThrow("ENVELOPE_READ_FAILED", "Falha ao ler a procuracao do veiculo.", pilha.error);
  return documento.data?.estado_transferencia === "PROCURACAO" || (pilha.count ?? 0) > 0;
}

function writeError(error: { code?: string; message?: string }, code: string, message: string): never {
  const rule = databaseRuleMessage(error);
  if (rule) throw new ApiHttpError(409, "REGRA", rule);
  console.error(`[${code}]`, { error });
  throw new ApiHttpError(400, code, message);
}

/**
 * Empilha um registro (explicado na observacao) ou "Guardado"/"No envelope". ADM: quem
 * registrou e hora retroativa. Repetir "guardado" nao gera linha nova.
 */
export async function registrarPosse(supabase: Supabase, actor: ActorContext, input: RegistrarPosseInput, origem?: string) {
  if (input.usuario_auth_user_id !== undefined || input.retirado_em != null) {
    requireRole(actor, "ADMINISTRADOR");
  }

  if (input.item === "procuracao" && !(await procuracaoDisponivel(supabase, input.carro_id))) {
    throw new ApiHttpError(409, "PROCURACAO_INDISPONIVEL", "Procuração só existe para veículo com o CRLV em PROCURAÇÃO.");
  }

  const holder =
    input.posse === "no_envelope"
      ? null
      : input.usuario_auth_user_id !== undefined
        ? input.usuario_auth_user_id
        : actor.authUserId;

  if (input.posse === "no_envelope" && !input.retirado_em) {
    const atual = (await listEstadoAtualByCarro(supabase, input.carro_id)).find((row) => row.item === input.item);
    if (atual?.status === "no_envelope") {
      throw new ApiHttpError(
        409,
        "ENVELOPE_SEM_MUDANCA",
        `${ENVELOPE_ITEM_LABEL[input.item]} já está ${guardadoLabel(input.item).toLowerCase()}.`,
        { atual }
      );
    }
  }

  const insertPayload: Database["public"]["Tables"]["controle_envelopes"]["Insert"] = {
    carro_id: input.carro_id,
    item: input.item,
    status: input.posse,
    usuario_auth_user_id: holder,
    observacao: input.observacao?.trim() || null
  };
  if (input.retirado_em) insertPayload.retirado_em = input.retirado_em;

  const feito = input.posse === "no_envelope" ? guardadoLabel(input.item).toLowerCase() : "registro";
  describeAudit(`${ENVELOPE_ITEM_LABEL[input.item]}: ${feito}${origem ? ` ${origem}` : ""}`);
  const { data, error } = await supabase.from("controle_envelopes").insert(insertPayload).select(SELECT_COLUMNS).single();
  if (error) writeError(error, "ENVELOPE_POSSE_FAILED", "Falha ao registrar.");

  const [row] = await withUserNames(supabase, asRawRows([data]));
  return row;
}

const PRAZO_DESFAZER_MS = 24 * 60 * 60 * 1000;

/**
 * Desfaz o "guardado" feito por engano: so quem registrou, em ate 24 h e se ainda for a ultima
 * linha da pilha. A linha sai (a auditoria guarda), e volta a valer a anterior, com a data dela.
 */
export async function desfazerGuardado(supabase: Supabase, actor: ActorContext, input: { carroId: string; item: EnvelopeItem; origem: string }) {
  const { data: pilha, error } = await supabase
    .from("controle_envelopes")
    .select("id,status,created_at")
    .eq("carro_id", input.carroId)
    .eq("item", input.item)
    .order("retirado_em", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(2);
  if (error) logAndThrow("ENVELOPE_READ_FAILED", "Falha ao conferir o registro.", error);
  const [ultima, anterior] = pilha ?? [];
  if (!ultima || !anterior || ultima.status !== "no_envelope") {
    throw new ApiHttpError(409, "ENVELOPE_SEM_MUDANCA", "Esse item já mudou depois da confirmação. Não dá mais para desconfirmar.");
  }

  // "Guardado" nao grava usuario na linha: quem registrou esta na auditoria do banco.
  const { data: autoria, error: autoriaError } = await supabase
    .from("log_alteracoes")
    .select("autor_usuario_id")
    .eq("tabela", "controle_envelopes")
    .eq("acao", "INSERT")
    .eq("pk", ultima.id)
    .limit(1)
    .maybeSingle();
  if (autoriaError) logAndThrow("ENVELOPE_READ_FAILED", "Falha ao conferir o registro.", autoriaError);
  if (!actor.userId || autoria?.autor_usuario_id !== actor.userId || Date.now() - Date.parse(ultima.created_at) > PRAZO_DESFAZER_MS) {
    throw new ApiHttpError(409, "DESCONFIRMAR_NEGADO", "Só quem confirmou pode desconfirmar, em até 24 horas.");
  }

  describeAudit(`${ENVELOPE_ITEM_LABEL[input.item]}: confirmação desfeita ${input.origem}`);
  const { error: deleteError } = await supabase.from("controle_envelopes").delete().eq("id", ultima.id);
  if (deleteError) writeError(deleteError, "ENVELOPE_DELETE_FAILED", "Falha ao desfazer o registro.");
}

/** Atalho "Guardado"/"No envelope" a partir de uma linha (o item e o veiculo dela). */
export async function registrarNoEnvelope(supabase: Supabase, actor: ActorContext, id: string, input: NoEnvelopeInput = {}) {
  const { data: linha, error } = await supabase.from("controle_envelopes").select("carro_id,item").eq("id", id).maybeSingle();
  if (error) logAndThrow("ENVELOPE_READ_FAILED", "Falha ao carregar o registro.", error);
  if (!linha) throw new ApiHttpError(404, "NOT_FOUND", "Registro nao encontrado.", { id });
  const item = ENVELOPE_ITEMS.find((entry) => entry === linha.item);
  if (!item) throw new ApiHttpError(400, "ENVELOPE_ITEM_INVALIDO", "Item desconhecido.");
  return registrarPosse(supabase, actor, {
    carro_id: linha.carro_id,
    item,
    posse: "no_envelope",
    retirado_em: input.retirado_em ?? input.devolvido_em ?? null
  });
}

/** ADM corrige uma linha da pilha (usuario, data, posse, item, observacao). */
export async function atualizarEnvelope(supabase: Supabase, actor: ActorContext, id: string, input: AtualizarEnvelopeInput) {
  requireRole(actor, "ADMINISTRADOR");

  const updatePayload: Database["public"]["Tables"]["controle_envelopes"]["Update"] = {};
  if (input.item !== undefined) updatePayload.item = input.item;
  if (input.status !== undefined) updatePayload.status = input.status;
  if (input.usuario_auth_user_id !== undefined) updatePayload.usuario_auth_user_id = input.usuario_auth_user_id;
  if (input.status === "no_envelope") updatePayload.usuario_auth_user_id = null;
  if (input.observacao !== undefined) updatePayload.observacao = input.observacao?.trim() || null;
  if (input.retirado_em !== undefined) updatePayload.retirado_em = input.retirado_em;

  describeAudit("Correção do controle de envelopes");
  const { data, error } = await supabase
    .from("controle_envelopes")
    .update(updatePayload)
    .eq("id", id)
    .select(SELECT_COLUMNS)
    .maybeSingle();
  if (error) writeError(error, "ENVELOPE_UPDATE_FAILED", "Falha ao atualizar o registro.");
  if (!data) throw new ApiHttpError(404, "NOT_FOUND", "Registro nao encontrado.", { id });

  const [row] = await withUserNames(supabase, asRawRows([data]));
  return row;
}

/** ADM apaga uma linha da pilha. A auditoria do banco guarda o estado anterior. */
export async function excluirEnvelope(supabase: Supabase, actor: ActorContext, id: string) {
  requireRole(actor, "ADMINISTRADOR");

  describeAudit("Exclusão no controle de envelopes");
  const { data, error } = await supabase.from("controle_envelopes").delete().eq("id", id).select(SELECT_COLUMNS).maybeSingle();
  if (error) writeError(error, "ENVELOPE_DELETE_FAILED", "Falha ao excluir o registro.");
  if (!data) throw new ApiHttpError(404, "NOT_FOUND", "Registro nao encontrado.", { id });
  return data;
}
