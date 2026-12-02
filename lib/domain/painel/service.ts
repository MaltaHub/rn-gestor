import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ApiHttpError } from "@/lib/api/errors";
import { listarRevisoes, type RevisaoAssistente } from "@/lib/domain/assistente/revisoes";
import type { Database } from "@/lib/supabase/database.types";

const numero = z.coerce.number();
const numeroOuNull = z.union([z.null(), numero]);

/** Formato de `fn_painel_metricas` (leitura única do painel). */
const metricasSchema = z.object({
  api: z.object({ chamadas: numero, erros: numero, lentas: numero, media_ms: numeroOuNull, max_ms: numeroOuNull }),
  horas: z.array(z.object({ hora: z.string(), chamadas: numero, erros: numero, media_ms: numeroOuNull })),
  rotas: z.array(z.object({ rota: z.string(), metodo: z.string(), chamadas: numero, erros: numero, media_ms: numeroOuNull, max_ms: numeroOuNull })),
  erros: z.object({
    api_24h: numero,
    api_7d: numero,
    tela_24h: numero,
    tela_7d: numero,
    ia_24h: numero,
    ia_7d: numero,
    rotinas_24h: numero,
    rotinas_7d: numero
  }),
  ia: z.object({
    total_usd: numero,
    mes_usd: numero,
    dia_usd: numero,
    chamadas: numero,
    falhas: numero,
    tokens_entrada: numero,
    tokens_saida: numero,
    media_ms: numeroOuNull,
    assistente: numero,
    whatsapp: numero
  }),
  banco: z.object({
    tamanho_mb: numero,
    cache_pct: numeroOuNull,
    conexoes: numero,
    conexoes_max: numero,
    desde: z.string().nullable(),
    lentas: z.array(z.object({ operacao: z.string(), tabela: z.string(), chamadas: numero, media_ms: numeroOuNull })),
    tabelas: z.array(z.object({ tabela: z.string(), mb: numero, linhas: numero }))
  }),
  rotinas: z.array(z.object({ nome: z.string(), ativa: z.boolean(), ultima: z.string().nullable(), situacao: z.string().nullable() }))
});

export type MetricasPainel = z.infer<typeof metricasSchema>;
export type PainelAdmin = { revisoes: RevisaoAssistente[]; metricas: MetricasPainel };

export async function carregarPainel(supabase: SupabaseClient<Database>): Promise<PainelAdmin> {
  const [revisoes, metricas] = await Promise.all([listarRevisoes(supabase), supabase.rpc("fn_painel_metricas")]);
  const lidas = metricas.error ? null : metricasSchema.safeParse(metricas.data);
  if (!lidas?.success) {
    console.error("[PAINEL_METRICAS_FAILED]", { error: metricas.error ?? lidas?.error });
    throw new ApiHttpError(500, "PAINEL_METRICAS_FAILED", "Falha ao carregar as métricas.");
  }
  return { revisoes, metricas: lidas.data };
}
