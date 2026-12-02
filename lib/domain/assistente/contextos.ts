import type { SupabaseClient } from "@supabase/supabase-js";
import { CONTEXTOS_AUTOMATICOS } from "@/lib/domain/anuncios/pendencias";
import type { ContextoPreco } from "@/lib/domain/assistente/tipos";
import type { VeiculoAssistente } from "@/lib/domain/assistente/veiculos";
import type { Database } from "@/lib/supabase/database.types";

export type LinhaContexto = {
  table_name: string;
  row_id: string;
  new_value: number | null;
  context: string;
  created_at: string;
  autor: { nome: string } | null;
};

const explica = (contexto: string) => /[\p{L}\p{N}]/u.test(contexto) && !CONTEXTOS_AUTOMATICOS.has(contexto);

/**
 * Por que o preço está assim: o contexto mais novo que gravou o valor ATUAL da tabela e o do
 * anúncio. Contexto de valor que já mudou não explica nada, o automático só repete a ação e
 * "." (preenchido só para salvar) não é motivo.
 */
export function contextosDoVeiculo(veiculo: VeiculoAssistente, linhas: LinhaContexto[]): ContextoPreco[] {
  const achar = (tabela: string, id: string, valor: number | null) =>
    valor == null
      ? undefined
      : linhas
          .filter((linha) => linha.table_name === tabela && linha.row_id === id && linha.new_value === valor && explica(linha.context))
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const alvos = [
    { onde: "Tabela" as const, linha: achar("carros", veiculo.id, veiculo.preco) },
    { onde: "Anúncio" as const, linha: veiculo.anuncio ? achar("anuncios", veiculo.anuncio.id, veiculo.anuncio.valor) : undefined }
  ];
  return alvos.flatMap(({ onde, linha }) => (linha ? [{ onde, texto: linha.context, autor: linha.autor?.nome ?? null, quando: linha.created_at }] : []));
}

/** O contexto é acessório: se a leitura falhar, a pendência aparece sem ele. */
export async function carregarContextos(supabase: SupabaseClient<Database>, veiculos: VeiculoAssistente[]): Promise<Map<string, ContextoPreco[]>> {
  const ids = veiculos.flatMap((veiculo) => [veiculo.id, ...(veiculo.anuncio ? [veiculo.anuncio.id] : [])]);
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("price_change_contexts")
    .select("table_name, row_id, new_value, context, created_at, autor:usuarios_acesso!price_change_contexts_created_by_fkey(nome)")
    .in("row_id", ids)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("[ASSISTENTE_CONTEXTOS_FAILED]", { error });
    return new Map();
  }
  const linhas = data as unknown as LinhaContexto[];
  return new Map(veiculos.map((veiculo) => [veiculo.id, contextosDoVeiculo(veiculo, linhas)]));
}
