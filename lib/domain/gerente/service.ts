import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiHttpError } from "@/lib/api/errors";
import { listAuditoria } from "@/lib/domain/auditoria/service";
import { isEstadoVendaDisponivel } from "@/lib/domain/carros/service";
import { calcularResumo, diasEntre, hojeBrasilia, intervalosDoPeriodo, type CarroEstoqueFato, type VendaFato } from "@/lib/domain/gerente/metricas";
import { paraMovimento, TABELAS_DO_TIPO } from "@/lib/domain/gerente/movimentos";
import type { FichaGerente, ListaMovimentos, PeriodoResumo, PrecoHistorico, ResumoGerente, TipoMovimento, VendaHistorico } from "@/lib/domain/gerente/types";
import { lerTodas } from "@/lib/domain/ler-todas";
import { agruparRepetidos } from "@/lib/domain/relatorios/repetidos";
import { getPainelVeiculo } from "@/lib/domain/vendedor/service";
import type { VendaEntradaDetalhe } from "@/lib/domain/vendedor/types";
import { signCoverThumbs } from "@/lib/files/cover-thumbs";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function falha(code: string, message: string, error: unknown): never {
  console.error(`[${code}]`, { error });
  throw new ApiHttpError(500, code, message);
}

type Usuario = { nome: string; auth_user_id: string | null; email: string | null };

async function usuarios(supabase: DomainSupabase): Promise<Usuario[]> {
  const { data, error } = await supabase.from("usuarios_acesso").select("nome, auth_user_id, email");
  if (error) falha("GERENTE_USUARIOS_FAILED", "Falha ao carregar os vendedores.", error);
  return (data ?? []) as Usuario[];
}

/** Nome do vendedor: id do Auth (vendas) ou o texto gravado no finalizado (às vezes o e-mail). */
function nomesDeVendedor(lista: Usuario[]) {
  const porAuth = new Map(lista.filter((u) => u.auth_user_id).map((u) => [u.auth_user_id as string, u.nome]));
  const porEmail = new Map(lista.filter((u) => u.email).map((u) => [String(u.email).toLowerCase(), u.nome]));
  return {
    porAuth: (id: string | null) => (id ? porAuth.get(id) ?? null : null),
    porTexto: (texto: string | null) => {
      const limpo = texto?.trim();
      if (!limpo) return null;
      return porEmail.get(limpo.toLowerCase()) ?? limpo;
    }
  };
}

// ------------------------------------------------------------------ resumo (métricas)

type CarroEstoqueRow = {
  id: string;
  placa: string;
  preco_original: number | null;
  data_entrada: string;
  estado_venda: string;
  proposito: string;
  foto_capa_id: string | null;
  tirou_fotos: boolean;
  cor: string | null;
  ano_fab: number | null;
  ano_mod: number | null;
  hodometro: number | null;
  local: string;
  modelos: { modelo: string | null } | null;
};

type VendaRow = {
  data_venda: string;
  valor_total: number | null;
  forma_pagamento: string;
  vendedor_auth_user_id: string;
  carros: { data_entrada: string | null } | null;
};

type FinalizadoRow = {
  data_venda: string | null;
  valor_venda: number | null;
  forma_pagamento: string | null;
  vendedor: string | null;
  data_entrada: string | null;
};

/**
 * Métricas do gerente. Vendas = `vendas` concluídas + `finalizados` (o carro
 * vendido há mais de 90 dias sai de `carros` e vira snapshot; as duas fontes
 * nunca repetem o mesmo veículo). Busca 2 períodos (atual + comparação).
 */
export async function getResumoGerente(supabase: DomainSupabase, periodo: PeriodoResumo, now: Date = new Date()): Promise<ResumoGerente> {
  const hoje = hojeBrasilia(now);
  const { anterior } = intervalosDoPeriodo(periodo, hoje);
  // Série de 12 meses também entra: começa no que vier antes.
  const inicioSerie = `${String(Number(hoje.slice(0, 4)) - 1)}-${hoje.slice(5, 7)}-01`;
  const inicio = anterior.de < inicioSerie ? anterior.de : inicioSerie;

  const [estoque, vendas, finalizados, entradasCarros, reservados, aEntregar, lista] = await Promise.all([
    lerTodas<CarroEstoqueRow>("GERENTE_ESTOQUE_FAILED", (de, ate) =>
      supabase
        .from("carros")
        .select("id, placa, preco_original, data_entrada, estado_venda, proposito, foto_capa_id, tirou_fotos, cor, ano_fab, ano_mod, hodometro, local, modelos(modelo)")
        .eq("em_estoque", true)
        .order("id")
        .range(de, ate)
    ),
    lerTodas<VendaRow>("GERENTE_VENDAS_FAILED", (de, ate) =>
      supabase
        .from("vendas")
        .select("data_venda, valor_total, forma_pagamento, vendedor_auth_user_id, carros(data_entrada)")
        .eq("estado_venda", "concluida")
        .gte("data_venda", inicio)
        .order("id")
        .range(de, ate)
    ),
    lerTodas<FinalizadoRow>("GERENTE_FINALIZADOS_FAILED", (de, ate) =>
      supabase
        .from("finalizados")
        .select("data_venda, valor_venda, forma_pagamento, vendedor, data_entrada")
        .gte("data_venda", inicio)
        .order("id")
        .range(de, ate)
    ),
    lerTodas<{ data_entrada: string }>("GERENTE_ENTRADAS_FAILED", (de, ate) =>
      supabase.from("carros").select("data_entrada").gte("data_entrada", inicio).order("id").range(de, ate)
    ),
    supabase.from("vendas").select("id", { count: "exact", head: true }).eq("estado_venda", "aberta"),
    supabase.from("vendas").select("id", { count: "exact", head: true }).eq("estado_venda", "concluida").eq("estagio", "aberto"),
    usuarios(supabase)
  ]);
  if (reservados.error) falha("GERENTE_VENDAS_FAILED", "Falha ao contar as reservas.", reservados.error);
  if (aEntregar.error) falha("GERENTE_VENDAS_FAILED", "Falha ao contar as entregas.", aEntregar.error);

  const nomes = nomesDeVendedor(lista);
  const fatos: VendaFato[] = [
    ...vendas.map((venda) => ({
      data: venda.data_venda,
      valor: venda.valor_total,
      vendedor: nomes.porAuth(venda.vendedor_auth_user_id),
      forma: venda.forma_pagamento,
      dataEntrada: venda.carros?.data_entrada ?? null
    })),
    ...finalizados
      .filter((fin): fin is FinalizadoRow & { data_venda: string } => Boolean(fin.data_venda))
      .map((fin) => ({
        data: fin.data_venda,
        valor: fin.valor_venda,
        vendedor: nomes.porTexto(fin.vendedor),
        forma: fin.forma_pagamento,
        dataEntrada: fin.data_entrada
      }))
  ];

  const carrosEstoque: CarroEstoqueFato[] = estoque.map((carro) => ({
    id: carro.id,
    placa: carro.placa,
    modelo: carro.modelos?.modelo ?? null,
    preco: carro.preco_original,
    dataEntrada: carro.data_entrada,
    coverUrl: null,
    // Repasse não é vitrine (pedido do Kaic, 2026-11-10).
    vitrine: carro.proposito === "VENDA" && isEstadoVendaDisponivel(carro.estado_venda),
    repasse: carro.proposito === "REPASSE",
    fotos: carro.tirou_fotos
  }));

  const resumo = calcularResumo({
    hoje,
    periodo,
    vendas: fatos,
    carrosEstoque,
    entradas: [
      ...entradasCarros.map((row) => row.data_entrada),
      ...finalizados.map((fin) => fin.data_entrada).filter((dia): dia is string => Boolean(dia))
    ],
    reservados: reservados.count ?? 0,
    aEntregar: aEntregar.count ?? 0,
    geradoEm: now.toISOString()
  });

  // Repetidos: a mesma regra do relatório (1ª palavra do modelo, 2+ disponíveis).
  const vitrine = new Set(carrosEstoque.filter((carro) => carro.vitrine).map((carro) => carro.id));
  const porId = new Map(estoque.map((carro) => [carro.id, carro]));
  resumo.repetidos = agruparRepetidos(
    estoque
      .filter((carro) => vitrine.has(carro.id))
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
      }))
  ).map((grupo) => ({
    familia: grupo.familia,
    rotulo: grupo.rotulo,
    carros: grupo.carros.map((carro) => ({
      carroId: carro.id,
      placa: carro.placa,
      modelo: carro.modelo,
      anoMod: carro.anoMod,
      hodometro: carro.hodometro,
      preco: carro.preco,
      fotos: porId.get(carro.id)?.tirou_fotos ?? false
    }))
  }));

  // Capas só dos parados (a lista que aparece).
  const capaPorCarro = new Map(estoque.map((carro) => [carro.id, carro.foto_capa_id]));
  const capas = await signCoverThumbs(supabase, resumo.parados.map((carro) => capaPorCarro.get(carro.carroId) ?? null));
  resumo.parados = resumo.parados.map((carro) => {
    const capa = capaPorCarro.get(carro.carroId);
    return { ...carro, coverUrl: capa ? capas[capa] ?? null : null };
  });
  return resumo;
}

// ------------------------------------------------------------------ movimentações

export async function listMovimentacoes(
  supabase: DomainSupabase,
  input: { tipo: TipoMovimento; cursor?: string | null; limit?: number }
): Promise<ListaMovimentos> {
  const result = await listAuditoria({
    supabase,
    filters: { tabelas: TABELAS_DO_TIPO[input.tipo], campoAlterado: input.tipo === "precos" ? "preco_original" : null },
    cursor: input.cursor,
    limit: input.limit ?? 30
  });
  return { itens: result.entries.map(paraMovimento), nextCursor: result.nextCursor };
}

// ------------------------------------------------------------------ ficha do veículo

type CarroExtraRow = {
  data_entrada: string;
  em_estoque: boolean;
  estado_veiculo: string | null;
  estado_anuncio: string | null;
  codigo_nota_fiscal: string | null;
  tem_fotos: boolean;
  created_at: string;
  ultima_alteracao: string;
};

type DocumentosRow = {
  estado_transferencia: string | null;
  envelope: string | null;
  valor_compra: number | null;
  observacao: string | null;
  remetentes: { nome: string | null } | null;
  responsaveis_virado: { nome: string | null } | null;
};

type VendaFichaRow = {
  id: string;
  estado_venda: string;
  estagio: string;
  data_venda: string | null;
  data_entrega: string | null;
  valor_total: number | null;
  forma_pagamento: string;
  comprador_nome: string | null;
  comprador_telefone: string | null;
  vendedor_auth_user_id: string;
  created_at: string;
  venda_entradas: Array<Omit<VendaEntradaDetalhe, "troca"> & { troca: { placa: string | null; cor: string | null; ano_mod: number | null; modelos: { modelo: string | null } | null } | null }>;
};

/**
 * Tudo de UM veículo para o gerente: o painel do vendedor + cadastro completo,
 * documentação (CRLV, valor de compra, fornecedor), anúncio, TODAS as vendas
 * (inclusive canceladas), histórico de preço e a linha do tempo da auditoria.
 */
export async function getFichaGerente(supabase: DomainSupabase, carroId: string): Promise<FichaGerente> {
  if (!UUID.test(carroId)) throw new ApiHttpError(400, "INVALID_ID", "Veículo inválido.");

  const [painel, extraRes, docRes, anuncioRes, vendasRes, precosRes, movimentosRes, lista] = await Promise.all([
    getPainelVeiculo(supabase, carroId),
    supabase
      .from("carros")
      .select("data_entrada, em_estoque, estado_veiculo, estado_anuncio, codigo_nota_fiscal, tem_fotos, created_at, ultima_alteracao")
      .eq("id", carroId)
      .maybeSingle(),
    supabase
      .from("documentos")
      .select("estado_transferencia, envelope, valor_compra, observacao, remetentes(nome), responsaveis_virado(nome)")
      .eq("carro_id", carroId)
      .maybeSingle(),
    supabase
      .from("anuncios")
      .select("estado_anuncio, valor_anuncio, no_instagram")
      .eq("carro_id", carroId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("vendas")
      .select(
        "id, estado_venda, estagio, data_venda, data_entrega, valor_total, forma_pagamento, comprador_nome, comprador_telefone, vendedor_auth_user_id, created_at, venda_entradas(*, troca:carros!venda_entradas_carro_troca_id_fkey(placa, cor, ano_mod, modelos(modelo)))"
      )
      .eq("carro_id", carroId)
      .order("created_at", { ascending: false }),
    listAuditoria({ supabase, filters: { tabela: "carros", pk: carroId, campoAlterado: "preco_original" }, limit: 50 }),
    listAuditoria({ supabase, filters: { carroId }, limit: 60 }),
    usuarios(supabase)
  ]);
  if (extraRes.error || !extraRes.data) falha("GERENTE_FICHA_FAILED", "Falha ao carregar o veículo.", extraRes.error);
  if (docRes.error) console.error("[GERENTE_FICHA_DOCS_FAILED]", { carroId, error: docRes.error });
  if (anuncioRes.error) console.error("[GERENTE_FICHA_ANUNCIO_FAILED]", { carroId, error: anuncioRes.error });
  if (vendasRes.error) falha("GERENTE_FICHA_FAILED", "Falha ao carregar as vendas do veículo.", vendasRes.error);

  const extra = extraRes.data as CarroExtraRow;
  const doc = (docRes.data ?? null) as DocumentosRow | null;
  const nomes = nomesDeVendedor(lista);

  const vendas: VendaHistorico[] = ((vendasRes.data ?? []) as unknown as VendaFichaRow[]).map((venda) => ({
    id: venda.id,
    estadoVenda: venda.estado_venda,
    estagio: venda.estagio,
    dataVenda: venda.data_venda,
    dataEntrega: venda.data_entrega,
    valorTotal: venda.valor_total,
    formaPagamento: venda.forma_pagamento,
    compradorNome: venda.comprador_nome,
    compradorTelefone: venda.comprador_telefone,
    vendedor: nomes.porAuth(venda.vendedor_auth_user_id),
    criadaEm: venda.created_at,
    entradas: (venda.venda_entradas ?? []).map((entrada) => ({
      ...entrada,
      troca: entrada.troca
        ? { placa: entrada.troca.placa, modelo: entrada.troca.modelos?.modelo ?? null, anoMod: entrada.troca.ano_mod, cor: entrada.troca.cor }
        : null
    }))
  }));

  const precos: PrecoHistorico[] = precosRes.entries.flatMap((entry) => {
    const change = entry.changes.find((item) => item.field === "preco_original");
    if (!change) return [];
    const numero = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
    return [{ at: entry.at, antes: numero(change.before), depois: numero(change.after), autor: entry.author.name, motivo: entry.details }];
  });

  const fimEstoque = extra.em_estoque ? hojeBrasilia() : painel.venda?.data_venda ? String(painel.venda.data_venda) : null;

  return {
    carro: {
      ...painel.carro,
      dataEntrada: extra.data_entrada,
      diasEmEstoque: fimEstoque ? diasEntre(extra.data_entrada, fimEstoque) : null,
      emEstoque: extra.em_estoque,
      estadoVeiculo: extra.estado_veiculo,
      estadoAnuncio: extra.estado_anuncio,
      codigoNotaFiscal: extra.codigo_nota_fiscal,
      temFotos: extra.tem_fotos,
      criadoEm: extra.created_at,
      ultimaAlteracao: extra.ultima_alteracao
    },
    situacao: painel.situacao,
    documentacao: doc
      ? {
          situacaoCrlv: doc.estado_transferencia,
          envelope: doc.envelope,
          valorCompra: doc.valor_compra,
          fornecedor: doc.remetentes?.nome ?? null,
          titular: doc.responsaveis_virado?.nome ?? null,
          observacao: doc.observacao
        }
      : null,
    anuncio: anuncioRes.data
      ? { estado: anuncioRes.data.estado_anuncio, valor: anuncioRes.data.valor_anuncio, noInstagram: anuncioRes.data.no_instagram }
      : null,
    vendas,
    precos,
    movimentos: movimentosRes.entries.map(paraMovimento),
    arquivos: painel.arquivos.length,
    documentosWord: painel.documentos.length
  };
}
