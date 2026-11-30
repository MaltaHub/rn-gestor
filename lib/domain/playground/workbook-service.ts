import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ActorContext } from "@/lib/api/auth";
import { ApiHttpError } from "@/lib/api/errors";
import type { Database, Json } from "@/lib/supabase/database.types";

type Supabase = SupabaseClient<Database>;

/** A Vercel recusa corpo acima de 4,5 MB; o CHECK do banco (5 MB) fica de reserva. */
export const PLAYGROUND_WORKBOOK_MAX_BYTES = 4 * 1024 * 1024;

export type PlaygroundWorkbookRecord = {
  workbook: Json;
  revisao: number;
  updated_at: string;
};

/**
 * O servidor guarda a pasta como veio (o cliente migra o formato ao ler);
 * aqui so garante a forma minima e o tamanho.
 */
export const salvarWorkbookSchema = z.object({
  workbook: z
    .object({ pages: z.array(z.object({ id: z.string().min(1) }).passthrough()).max(200) })
    .passthrough(),
  /** Revisao que o cliente leu; 0 = ainda nao ha pasta na nuvem. */
  revisao_base: z.number().int().min(0),
  /** Sobrescreve mesmo que a nuvem tenha mudado (o usuario escolheu "manter a deste navegador"). */
  forcar: z.boolean().optional()
});

export type SalvarWorkbookInput = z.infer<typeof salvarWorkbookSchema>;

const SEM_USUARIO = () =>
  new ApiHttpError(401, "PLAYGROUND_SEM_USUARIO", "Entre com seu usuário para salvar o Playground na nuvem.");

/**
 * So usuario cadastrado (usuarios_acesso.auth_user_id) tem nuvem. O ator de
 * desenvolvimento/e2e (cabecalhos x-auth-user-id) cai aqui e fica so na copia local.
 */
async function ownerId(supabase: Supabase, actor: ActorContext): Promise<string> {
  if (!actor.authUserId) throw SEM_USUARIO();
  const { count, error } = await supabase
    .from("usuarios_acesso")
    .select("id", { count: "exact", head: true })
    .eq("auth_user_id", actor.authUserId);
  if (error) failed("PLAYGROUND_USER_CHECK_FAILED", "Falha ao conferir o usuário.", error);
  if (!count) throw SEM_USUARIO();
  return actor.authUserId;
}

function failed(code: string, message: string, error: unknown): never {
  console.error(`[${code}]`, { error });
  throw new ApiHttpError(500, code, message);
}

async function lerWorkbook(supabase: Supabase, userId: string): Promise<PlaygroundWorkbookRecord | null> {
  const { data, error } = await supabase
    .from("playground_workbooks")
    .select("workbook,revisao,updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) failed("PLAYGROUND_LOAD_FAILED", "Falha ao carregar o Playground da nuvem.", error);
  return data;
}

export async function carregarWorkbook(supabase: Supabase, actor: ActorContext): Promise<PlaygroundWorkbookRecord | null> {
  return lerWorkbook(supabase, await ownerId(supabase, actor));
}

/**
 * Grava com trava otimista: so passa se a revisao da nuvem ainda e a que o
 * cliente leu. Caso contrario devolve `conflito` com a versao atual para o usuario
 * escolher (resposta normal, nao erro: em producao os `details` de erro nao chegam ao cliente).
 */
export type SalvarWorkbookResultado =
  | { conflito: false; revisao: number; updated_at: string }
  | { conflito: true; atual: PlaygroundWorkbookRecord | null };

export async function salvarWorkbook(
  supabase: Supabase,
  actor: ActorContext,
  input: SalvarWorkbookInput
): Promise<SalvarWorkbookResultado> {
  const userId = await ownerId(supabase, actor);
  const bytes = new TextEncoder().encode(JSON.stringify(input.workbook)).length;
  if (bytes > PLAYGROUND_WORKBOOK_MAX_BYTES) {
    throw new ApiHttpError(413, "PLAYGROUND_GRANDE_DEMAIS", "O Playground passou de 4 MB. Apague páginas ou dados antigos para salvar na nuvem.");
  }

  const atual = await lerWorkbook(supabase, userId);
  const workbook = input.workbook as Json;

  if (!atual) {
    const { data, error } = await supabase
      .from("playground_workbooks")
      .insert({ user_id: userId, workbook, revisao: 1 })
      .select("revisao,updated_at")
      .single();
    if (error?.code === "23505") return conflito(supabase, userId);
    if (error) failed("PLAYGROUND_SAVE_FAILED", "Falha ao salvar o Playground na nuvem.", error);
    return { conflito: false, ...data };
  }

  if (!input.forcar && atual.revisao !== input.revisao_base) {
    return { conflito: true, atual };
  }

  const { data, error } = await supabase
    .from("playground_workbooks")
    .update({ workbook, revisao: atual.revisao + 1 })
    .eq("user_id", userId)
    .eq("revisao", atual.revisao)
    .select("revisao,updated_at")
    .maybeSingle();
  if (error) failed("PLAYGROUND_SAVE_FAILED", "Falha ao salvar o Playground na nuvem.", error);
  if (!data) return conflito(supabase, userId);
  return { conflito: false, ...data };
}

async function conflito(supabase: Supabase, userId: string): Promise<SalvarWorkbookResultado> {
  return { conflito: true, atual: await lerWorkbook(supabase, userId) };
}
