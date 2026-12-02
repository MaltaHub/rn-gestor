import { ApiHttpError } from "@/lib/api/errors";

const LOTE = 1000;

/**
 * Lê todas as linhas de uma consulta em lotes (o PostgREST corta em 1.000 por
 * resposta). A consulta precisa de ordem estável (`.order("id")`).
 */
export async function lerTodas<T>(
  code: string,
  consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await consulta(de, de + LOTE - 1);
    if (error) {
      console.error(`[${code}]`, { error });
      throw new ApiHttpError(500, code, "Falha ao carregar os dados.");
    }
    const lote = (data ?? []) as T[];
    linhas.push(...lote);
    if (lote.length < LOTE) return linhas;
  }
}
