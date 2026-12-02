import type { SupabaseClient } from "@supabase/supabase-js";
import { isEstadoVendaDisponivel } from "@/lib/domain/carros/service";
import { lerTodas } from "@/lib/domain/ler-todas";
import type { RelatorioCompacto } from "@/lib/domain/relatorios/compacto";
import { ENVELOPES_NA_LOJA, relatorioDocumentos, type DocumentoRelatorio } from "@/lib/domain/relatorios/documentos";
import { agruparRepetidos, relatorioRepetidos, type CarroRepetido, type GrupoRepetido } from "@/lib/domain/relatorios/repetidos";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

/** Relatórios prontos (allow-list: o cliente escolhe o id, nunca a consulta). */
export const RELATORIOS = ["repetidos", "documentos"] as const;
export type RelatorioId = (typeof RELATORIOS)[number];

export const RELATORIO_LABEL: Record<RelatorioId, string> = {
  repetidos: "Repetidos",
  documentos: "Documentos"
};

export function isRelatorioId(value: string): value is RelatorioId {
  return (RELATORIOS as readonly string[]).includes(value);
}

type CarroRow = {
  id: string;
  placa: string;
  cor: string | null;
  ano_fab: number | null;
  ano_mod: number | null;
  hodometro: number | null;
  preco_original: number | null;
  local: string;
  estado_venda: string;
  proposito: string;
  modelos: { modelo: string | null } | null;
};

/** Disponíveis = a vitrine (em estoque, à venda, DISPONÍVEL/NOVO) — mesma regra do Início e do Gerente. */
export async function carrosDisponiveis(supabase: DomainSupabase): Promise<CarroRepetido[]> {
  const linhas = await lerTodas<CarroRow>("RELATORIO_CARROS_FAILED", (de, ate) =>
    supabase
      .from("carros")
      .select("id, placa, cor, ano_fab, ano_mod, hodometro, preco_original, local, estado_venda, proposito, modelos(modelo)")
      .eq("em_estoque", true)
      .order("id")
      .range(de, ate)
  );
  return linhas
    .filter((carro) => carro.proposito === "VENDA" && isEstadoVendaDisponivel(carro.estado_venda))
    .map((carro) => ({
      id: carro.id,
      placa: carro.placa,
      modelo: carro.modelos?.modelo ?? null,
      cor: carro.cor,
      anoFab: carro.ano_fab,
      anoMod: carro.ano_mod,
      hodometro: carro.hodometro,
      preco: carro.preco_original,
      local: carro.local
    }));
}

export async function gruposRepetidos(supabase: DomainSupabase): Promise<GrupoRepetido[]> {
  return agruparRepetidos(await carrosDisponiveis(supabase));
}

type DocumentoRow = {
  envelope: string | null;
  estado_transferencia: string | null;
  carros: { placa: string; renavam: string | null } | null;
  responsaveis_virado: { nome: string | null } | null;
};

async function documentosNaLoja(supabase: DomainSupabase): Promise<DocumentoRelatorio[]> {
  const linhas = await lerTodas<DocumentoRow>("RELATORIO_DOCUMENTOS_FAILED", (de, ate) =>
    supabase
      .from("documentos")
      .select("envelope, estado_transferencia, carros(placa, renavam), responsaveis_virado(nome)")
      .in("envelope", [...ENVELOPES_NA_LOJA])
      .order("carro_id")
      .range(de, ate)
  );
  return linhas
    .filter((linha) => linha.carros?.placa)
    .map((linha) => ({
      placa: linha.carros!.placa,
      renavam: linha.carros!.renavam,
      titular: linha.responsaveis_virado?.nome ?? null,
      crlv: linha.estado_transferencia,
      envelope: linha.envelope
    }));
}

/** O relatório pronto, já com os valores formatados (o cliente só desenha). */
export async function getRelatorio(supabase: DomainSupabase, id: RelatorioId): Promise<RelatorioCompacto> {
  if (id === "repetidos") return relatorioRepetidos(await carrosDisponiveis(supabase));
  return relatorioDocumentos(await documentosNaLoja(supabase));
}
