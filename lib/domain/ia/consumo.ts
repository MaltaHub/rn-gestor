import { getSupabaseAdmin } from "@/lib/api/supabase-admin";

export type OrigemIa = "assistente" | "whatsapp";

/** Dólares por milhão de tokens do Claude Haiku 5.5 (pedidos de até 100 mil tokens). */
const PRECO_USD = { entrada: 0.1, saida: 0.5 };

export function custoUsd(tokensEntrada: number, tokensSaida: number): number {
  return (tokensEntrada * PRECO_USD.entrada + tokensSaida * PRECO_USD.saida) / 1_000_000;
}

/** Uma linha por chamada à IA. Falha ao registrar nunca derruba o pedido da pessoa. */
export async function registrarConsumo(dados: {
  origem: OrigemIa;
  usuarioId: string | null;
  modelo: string;
  tokensEntrada: number;
  tokensSaida: number;
  duracaoMs: number;
  ok: boolean;
}): Promise<void> {
  try {
    const { error } = await getSupabaseAdmin().from("ia_consumo").insert({
      origem: dados.origem,
      usuario_id: dados.usuarioId,
      modelo: dados.modelo,
      tokens_entrada: dados.tokensEntrada,
      tokens_saida: dados.tokensSaida,
      custo_usd: custoUsd(dados.tokensEntrada, dados.tokensSaida),
      duracao_ms: dados.duracaoMs,
      ok: dados.ok
    });
    if (error) console.error("[IA_CONSUMO_FAILED]", { error });
  } catch (error) {
    console.error("[IA_CONSUMO_FAILED]", { error: error instanceof Error ? error.message : String(error) });
  }
}
