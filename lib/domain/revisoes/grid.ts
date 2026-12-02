import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiHttpError } from "@/lib/api/errors";
import { hojeBrasilia } from "@/lib/domain/gerente/metricas";
import { situacaoRevisao } from "@/lib/domain/revisoes/situacao";
import type { Database } from "@/lib/supabase/database.types";

type GridRow = Record<string, unknown>;

const texto = (value: unknown) => (typeof value === "string" && value ? value : null);
const numero = (value: unknown) => (typeof value === "number" ? value : null);

/** Grid de REVISÕES: placa e SITUAÇÃO (colunas virtuais) a partir do carro. */
export async function enrichRevisaoGridRows(supabase: SupabaseClient<Database>, rows: GridRow[]): Promise<GridRow[]> {
  const ids = rows.map((row) => texto(row.carro_id)).filter((id): id is string => id !== null);
  if (ids.length === 0) return rows;
  const { data, error } = await supabase.from("carros").select("id, placa, hodometro").in("id", ids);
  if (error) {
    console.error("[REVISOES_GRID_FAILED]", { error });
    throw new ApiHttpError(500, "REVISOES_GRID_FAILED", "Falha ao carregar os veículos das revisões.");
  }
  const carros = new Map((data ?? []).map((carro) => [carro.id, carro]));
  const hoje = hojeBrasilia();
  return rows.map((row) => {
    const carro = carros.get(String(row.carro_id ?? ""));
    return {
      ...row,
      placa: carro?.placa ?? null,
      situacao: situacaoRevisao({
        garantiaSituacao: texto(row.garantia_situacao),
        proximaEm: texto(row.proxima_revisao_em),
        proximaKm: numero(row.proxima_revisao_km),
        hodometro: carro?.hodometro ?? null,
        hoje
      })
    };
  });
}
