import { after, type NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/api/supabase-admin";

/** Ids, placas e chaves viram ":id": a métrica é da rota, e nada do pedido vai para a tabela. */
export function rotaDaMetrica(pathname: string): string {
  return pathname
    .split("/")
    .map((parte) => (parte !== "v1" && (/\d/.test(parte) || parte.length > 30) ? ":id" : parte))
    .join("/")
    .slice(0, 120);
}

/**
 * Velocidade e erro (5xx) da rota, gravados DEPOIS da resposta: medir não atrasa ninguém. Só em
 * produção (o banco é um só). 4xx fica fora: é recusa esperada e deixaria qualquer um criar rotas.
 */
export function registrarMetrica(req: NextRequest, status: number, ms: number): void {
  if (process.env.VERCEL_ENV !== "production" || (status >= 400 && status < 500)) return;
  try {
    const { pathname } = new URL(req.url);
    after(async () => {
      try {
        const { error } = await getSupabaseAdmin().rpc("fn_metricas_api_registrar", {
          p_rota: rotaDaMetrica(pathname),
          p_metodo: req.method,
          p_ms: Math.round(ms),
          p_erro: status >= 500
        });
        if (error) console.error("[METRICA_FAILED]", { error });
      } catch (error) {
        console.error("[METRICA_FAILED]", { error: error instanceof Error ? error.message : String(error) });
      }
    });
  } catch {
    // Fora de uma requisição do Next (teste): sem métrica.
  }
}
