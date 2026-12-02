import type { GridTableName, GridTablePolicy } from "@/lib/domain/grid-policy";
import { GRID_TABLE_POLICIES } from "@/lib/domain/grid-policy";

/**
 * Tipo logico de cada coluna do grid (metadado de tipagem por coluna).
 *
 * - "string": texto, UUID, email, descricao
 * - "number": numero inteiro ou decimal
 * - "boolean": flag verdadeiro/falso
 * - "date": timestamp ISO (created_at, data_venda, etc.)
 * - "unknown": fallback pra colunas sem tipagem declarada
 */
export type ColumnType = "string" | "number" | "boolean" | "date" | "unknown";

export type GridTableConfig = GridTablePolicy & {
  table: GridTableName;
  label: string;
  primaryKey: string;
  defaultHeader: string[];
  excludedColumns?: string[];
  searchableColumns: string[];
  lockedColumns: string[];
  readableColumns: string[];
  editableColumns: string[];
  formColumns: string[];
  formOnlyColumns: string[];
  virtualColumns: string[];
  filterableColumns: string[];
  sortableColumns: string[];
  defaultSort: Array<{ column: string; dir: "asc" | "desc" }>;
  /**
   * Tipo declarado de cada coluna do `defaultHeader` (e formOnlyColumns).
   * Opcional: sheets sem essa declaracao caem em "unknown" pelo getSheetSchema.
   */
  columnTypes?: Record<string, ColumnType>;
  /**
   * Valores iniciais ao abrir o formulario de NOVO registro (insert). Chave =
   * coluna; valor sempre string (booleans como "true"/"false"; lookups como o code).
   * Sobrescreve o seed generico; o usuario ainda pode alterar antes de salvar.
   */
  newRecordDefaults?: Record<string, string>;
};

type GridTableConfigInput = Omit<
  GridTableConfig,
  | "table"
  | "minReadRole"
  | "minWriteRole"
  | "minDeleteRole"
  | "readOnly"
  | "readableColumns"
  | "editableColumns"
  | "formColumns"
  | "formOnlyColumns"
  | "virtualColumns"
  | "filterableColumns"
  | "sortableColumns"
> & {
  readableColumns?: string[];
  editableColumns?: string[];
  formColumns?: string[];
  formOnlyColumns?: string[];
  virtualColumns?: string[];
  filterableColumns?: string[];
  sortableColumns?: string[];
  columnTypes?: Record<string, ColumnType>;
};

function defineGridTableConfig(table: GridTableName, config: GridTableConfigInput): GridTableConfig {
  const policy = GRID_TABLE_POLICIES[table];
  const excludedColumns = config.excludedColumns ?? [];
  const formOnlyColumns = config.formOnlyColumns ?? [];
  const virtualColumns = config.virtualColumns ?? [];
  const virtualColumnSet = new Set(virtualColumns);
  const readableColumns =
    config.readableColumns ??
    Array.from(
      new Set([...config.defaultHeader, ...config.searchableColumns, ...config.lockedColumns, ...excludedColumns, ...formOnlyColumns])
    );
  const editableColumns =
    config.editableColumns ??
    config.defaultHeader.filter(
      (column) => !config.lockedColumns.includes(column) && !column.startsWith("__") && !virtualColumnSet.has(column)
    );
  const formColumns = config.formColumns ?? (policy.readOnly ? [] : editableColumns);
  const filterableColumns =
    config.filterableColumns ??
    Array.from(
      new Set(
        readableColumns.filter(
          (column) => !column.startsWith("__") && !virtualColumnSet.has(column) && !excludedColumns.includes(column)
        )
      )
    );
  const sortableColumns =
    config.sortableColumns ??
    Array.from(
      new Set(
        [...config.defaultSort.map((rule) => rule.column), ...config.defaultHeader].filter(
          (column) => !column.startsWith("__") && !virtualColumnSet.has(column)
        )
      )
    );

  return {
    table,
    ...config,
    excludedColumns,
    readableColumns,
    editableColumns,
    formColumns,
    formOnlyColumns,
    virtualColumns,
    filterableColumns,
    sortableColumns,
    ...policy
  };
}

const GRID_TABLES: Record<GridTableName, GridTableConfig> = {
  carros: defineGridTableConfig("carros", {
    label: "Carros",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "placa",
      "chassi",
      "renavam",
      "crv",
      "crv_codigo_seguranca",
      "codigo_nota_fiscal",
      "modelo_id",
      "local",
      "estado_venda",
      "estado_anuncio",
      "placa_anunciado_repetido",
      "estado_veiculo",
      "em_estoque",
      "participa_calculos",
      "proposito",
      "tirou_fotos",
      "tem_chave_r",
      "tem_manual",
      "garantia_fabrica",
      "revisado",
      "os_supply_appscript_check",
      "cor",
      "ano_fab",
      "ano_mod",
      "hodometro",
      "preco_original",
      "ano_ipva_pago",
      "created_at",
      "updated_at"
    ],
    // info_confirmada: tupla jsonb {campos, chave_manual} — legivel (para a
    // fonte amarela do grid) mas fora do header e nao editavel direto; so o
    // menu "Confirmar" a altera (endpoint dedicado).
    excludedColumns: ["os_supply_appscript_check", "info_confirmada"],
    formOnlyColumns: [],
    // Novo veiculo abre com estado de preparacao, disponivel, sem chave e sem manual.
    newRecordDefaults: {
      estado_veiculo: "PREPARAÇÃO",
      estado_venda: "DISPONÍVEL",
      proposito: "VENDA",
      tem_chave_r: "false",
      tem_manual: "false",
      garantia_fabrica: "",
      revisado: ""
    },
    editableColumns: [
      "placa",
      "chassi",
      "renavam",
      "crv",
      "crv_codigo_seguranca",
      "codigo_nota_fiscal",
      "modelo_id",
      "local",
      "estado_venda",
      "estado_veiculo",
      "em_estoque",
      "participa_calculos",
      "proposito",
      "tem_chave_r",
      "tem_manual",
      "garantia_fabrica",
      "revisado",
      "cor",
      "ano_fab",
      "ano_mod",
      "hodometro",
      "preco_original",
      "ano_ipva_pago"
    ],
    formColumns: [
      "placa",
      "chassi",
      "renavam",
      "crv",
      "crv_codigo_seguranca",
      "codigo_nota_fiscal",
      "modelo_id",
      "local",
      "estado_venda",
      "estado_veiculo",
      "em_estoque",
      "participa_calculos",
      "proposito",
      "tem_chave_r",
      "tem_manual",
      "garantia_fabrica",
      "revisado",
      "cor",
      "ano_fab",
      "ano_mod",
      "hodometro",
      "preco_original",
      "ano_ipva_pago"
    ],
    searchableColumns: ["placa", "chassi", "cor", "placa_anunciado_repetido", "codigo_nota_fiscal"],
    // placa_anunciado_repetido e calculado pelo sync de anuncios — somente leitura.
    lockedColumns: [
      "id",
      "created_at",
      "updated_at",
      "ultima_alteracao",
      "os_supply_appscript_check",
      "placa_anunciado_repetido"
    ],
    defaultSort: [{ column: "created_at", dir: "desc" }],
    columnTypes: {
      id: "string",
      placa: "string",
      chassi: "string",
      renavam: "string",
      crv: "string",
      crv_codigo_seguranca: "string",
      codigo_nota_fiscal: "string",
      modelo_id: "string",
      local: "string",
      estado_venda: "string",
      estado_anuncio: "string",
      placa_anunciado_repetido: "string",
      estado_veiculo: "string",
      em_estoque: "boolean",
      participa_calculos: "boolean",
      proposito: "string",
      tirou_fotos: "boolean",
      tem_chave_r: "boolean",
      tem_manual: "boolean",
      garantia_fabrica: "boolean",
      revisado: "boolean",
      os_supply_appscript_check: "boolean",
      cor: "string",
      ano_fab: "number",
      ano_mod: "number",
      hodometro: "number",
      preco_original: "number",
      ano_ipva_pago: "number",
      created_at: "date",
      updated_at: "date",
      ultima_alteracao: "date"
    }
  }),
  anuncios: defineGridTableConfig("anuncios", {
    label: "Anuncios",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "carro_id",
      "anuncio_legado",
      "id_anuncio_legado",
      "no_instagram",
      "estado_anuncio",
      "placa_anunciado_repetido",
      "valor_anuncio",
      "descricao",
      "preco_carro_atual",
      "__insight_message",
      "created_at",
      "updated_at"
    ],
    virtualColumns: ["preco_carro_atual", "__insight_message"],
    editableColumns: [
      "carro_id",
      "estado_anuncio",
      "valor_anuncio",
      "descricao",
      "anuncio_legado",
      "id_anuncio_legado",
      "no_instagram"
    ],
    formColumns: [
      "carro_id",
      "estado_anuncio",
      "valor_anuncio",
      "descricao",
      "anuncio_legado",
      "id_anuncio_legado",
      "no_instagram"
    ],
    excludedColumns: [
      "__has_pending_action",
      "__delete_recommended",
      "__replace_recommended",
      "__replacement_carro_id",
      "__missing_data",
      "__insight_code",
      "__valor_anuncio_sugerido",
      "__reference_group_id",
      "__reference_kind",
      "__reference_from_repeated"
    ],
    searchableColumns: ["estado_anuncio", "carro_id", "id_anuncio_legado", "descricao", "placa_anunciado_repetido"],
    // placa_anunciado_repetido e calculado pelo sync de anuncios — somente leitura.
    lockedColumns: ["id", "created_at", "updated_at", "preco_carro_atual", "placa_anunciado_repetido"],
    defaultSort: [{ column: "created_at", dir: "desc" }],
    // Novo anuncio abre como "Anunciado", sem obsoleto (legado) e sem Instagram.
    newRecordDefaults: {
      estado_anuncio: "ANUNCIADO",
      anuncio_legado: "false",
      no_instagram: "false"
    }
  }),
  vendas: defineGridTableConfig("vendas", {
    label: "Vendas",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "estagio",
      "data_venda",
      "data_entrega",
      "carro_id",
      "vendedor_auth_user_id",
      "canal_cliente",
      "comprador_nome",
      "comprador_documento",
      "comprador_rg",
      "comprador_telefone",
      "comprador_cidade_estado",
      "forma_pagamento",
      "valor_total",
      "valor_entrada",
      "desconto",
      "financ_banco",
      "financ_valor",
      "financ_parcelas_qtde",
      "financ_parcela_valor",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "tipo_transferencia",
      "valor_transferencia",
      "debitos",
      "debitos_valor",
      "estado_venda",
      "observacao",
      "created_at"
    ],
    editableColumns: [
      "carro_id",
      "vendedor_auth_user_id",
      "data_venda",
      "data_entrega",
      "valor_total",
      "desconto",
      "forma_pagamento",
      "estado_venda",
      "estagio",
      "canal_cliente",
      "observacao",
      "debitos",
      "debitos_valor",
      "comprador_nome",
      "comprador_documento",
      "comprador_rg",
      "comprador_telefone",
      "comprador_email",
      "comprador_endereco",
      "comprador_cep",
      "comprador_cidade_estado",
      "financ_banco",
      "financ_valor",
      "financ_parcelas_qtde",
      "financ_parcela_valor",
      "financ_taxa_mensal",
      "financ_primeira_em",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "tipo_transferencia",
      "valor_transferencia",
      "seguro_seguradora",
      "seguro_apolice",
      "seguro_valor",
      "seguro_validade"
    ],
    formColumns: [
      "carro_id",
      "vendedor_auth_user_id",
      "data_venda",
      "data_entrega",
      "valor_total",
      "desconto",
      "debitos",
      "debitos_valor",
      "forma_pagamento",
      "estado_venda",
      "estagio",
      "canal_cliente",
      "comprador_nome",
      "comprador_documento",
      "comprador_rg",
      "comprador_telefone",
      "comprador_email",
      "comprador_endereco",
      "comprador_cep",
      "comprador_cidade_estado",
      "financ_banco",
      "financ_valor",
      "financ_parcelas_qtde",
      "financ_parcela_valor",
      "financ_taxa_mensal",
      "financ_primeira_em",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "tipo_transferencia",
      "valor_transferencia",
      "seguro_seguradora",
      "seguro_apolice",
      "seguro_valor",
      "seguro_validade",
      "observacao"
    ],
    searchableColumns: [
      "comprador_nome",
      "comprador_documento",
      "comprador_rg",
      "comprador_cidade_estado",
      "estado_venda",
      "estagio",
      "forma_pagamento",
      "canal_cliente",
      "financ_banco",
      "seguro_seguradora",
      "tipo_transferencia",
      "observacao"
    ],
    // valor_entrada e denormalizado (soma de venda_entradas, trigger no banco).
    lockedColumns: ["id", "valor_entrada", "created_at", "updated_at", "created_by_user_id"],
    defaultSort: [
      { column: "data_venda", dir: "desc" },
      { column: "created_at", dir: "desc" }
    ],
    columnTypes: {
      id: "string",
      data_venda: "date",
      data_entrega: "date",
      carro_id: "string",
      vendedor_auth_user_id: "string",
      canal_cliente: "string",
      comprador_nome: "string",
      comprador_documento: "string",
      comprador_rg: "string",
      comprador_telefone: "string",
      comprador_email: "string",
      comprador_endereco: "string",
      comprador_cep: "string",
      comprador_cidade_estado: "string",
      forma_pagamento: "string",
      valor_total: "number",
      valor_entrada: "number",
      desconto: "number",
      debitos: "string",
      debitos_valor: "number",
      estado_venda: "string",
      estagio: "string",
      observacao: "string",
      financ_banco: "string",
      financ_valor: "number",
      financ_parcelas_qtde: "number",
      financ_parcela_valor: "number",
      financ_taxa_mensal: "number",
      financ_primeira_em: "date",
      cartao_parcelas_qtde: "number",
      cartao_parcela_valor: "number",
      tipo_transferencia: "string",
      valor_transferencia: "number",
      seguro_seguradora: "string",
      seguro_apolice: "string",
      seguro_valor: "number",
      seguro_validade: "date",
      created_at: "date",
      updated_at: "date",
      created_by_user_id: "string"
    }
  }),
  venda_entradas: defineGridTableConfig("venda_entradas", {
    label: "Entradas de venda",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "venda_id",
      "tipo",
      "valor",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "carro_troca_id",
      "carro_troca_finalizado_id",
      "descricao",
      "debitos",
      "debitos_valor",
      "created_at"
    ],
    editableColumns: [
      "venda_id",
      "tipo",
      "valor",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "carro_troca_id",
      "descricao",
      "debitos",
      "debitos_valor"
    ],
    formColumns: [
      "venda_id",
      "tipo",
      "valor",
      "cartao_parcelas_qtde",
      "cartao_parcela_valor",
      "carro_troca_id",
      "descricao",
      "debitos",
      "debitos_valor"
    ],
    searchableColumns: ["tipo", "descricao", "venda_id", "carro_troca_id"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }],
    columnTypes: {
      id: "string",
      venda_id: "string",
      tipo: "string",
      valor: "number",
      cartao_parcelas_qtde: "number",
      cartao_parcela_valor: "number",
      carro_troca_id: "string",
      descricao: "string",
      debitos: "string",
      debitos_valor: "number",
      created_at: "date",
      updated_at: "date"
    }
  }),
  documentos: defineGridTableConfig("documentos", {
    label: "Documentos",
    primaryKey: "carro_id",
    // Processo documental do veiculo: compra (origem, fornecedor, valor), situacao
    // do CRLV (AGUARDANDO | BRANCO | PROCURACAO | VIRADO) + titular do virado
    // (responsavel_virado_id -> responsaveis_virado), e envelope.
    // Notas fiscais e pericias tem tabela propria (1 arquivo = 1 registro).
    defaultHeader: [
      "carro_id",
      "placa",
      "origem",
      "origem_venda_id",
      "origem_finalizado_id",
      "remetente_id",
      "valor_compra",
      "estado_transferencia",
      "responsavel_virado_id",
      "envelope",
      "observacao",
      "__insight_message",
      "created_at",
      "updated_at"
    ],
    // placa e __insight_message vem do enriquecimento (lib/api/documentos-insights).
    virtualColumns: ["placa", "__insight_message"],
    excludedColumns: ["__finalizar_documento", "__missing_data", "__insight_code"],
    // Todos os campos do parser agora sao editaveis manualmente ("campos abertos"):
    // o reparse continua sobrescrevendo quando casa um token de nome de arquivo,
    // mas o usuario pode bloquear a automacao por pasta (botao "Automatizar") para
    // que a edicao manual fique. So carro_id e timestamps permanecem travados.
    editableColumns: [
      "carro_id",
      "origem",
      "origem_venda_id",
      "remetente_id",
      "valor_compra",
      "estado_transferencia",
      "responsavel_virado_id",
      "envelope",
      "observacao"
    ],
    formColumns: [
      "carro_id",
      "origem",
      "origem_venda_id",
      "remetente_id",
      "valor_compra",
      "estado_transferencia",
      "responsavel_virado_id",
      "envelope",
      "observacao"
    ],
    searchableColumns: ["carro_id", "observacao"],
    // origem_finalizado_id: so a rotina de finalizacao grava (venda de origem ja apagada).
    lockedColumns: ["carro_id", "placa", "origem_finalizado_id", "created_at", "updated_at", "__insight_message"],
    // Envelopes FECHANDO primeiro (coluna gerada envelope_ordem), depois recentes.
    // Vale enquanto o usuário não aplica um sort próprio (que substitui este).
    defaultSort: [
      { column: "envelope_ordem", dir: "asc" },
      { column: "created_at", dir: "desc" }
    ],
    // Novo documento abre com origem "Compra" e CRLV aguardando.
    newRecordDefaults: {
      origem: "COMPRA",
      estado_transferencia: "AGUARDANDO"
    }
  }),
  notas_fiscais: defineGridTableConfig("notas_fiscais", {
    label: "Notas fiscais",
    primaryKey: "id",
    // Criada ao classificar o arquivo "Nota de entrada/saída" na pasta do veículo;
    // dados por OCR ou manual. Comprador fica em vendas; fornecedor em documentos.
    defaultHeader: ["id", "carro_id", "tipo", "numero", "serie", "chave_acesso", "data_emissao", "valor", "created_at", "updated_at"],
    excludedColumns: ["arquivo_id"],
    editableColumns: ["carro_id", "tipo", "numero", "serie", "chave_acesso", "data_emissao", "valor"],
    formColumns: ["carro_id", "tipo", "numero", "serie", "chave_acesso", "data_emissao", "valor"],
    searchableColumns: ["numero", "chave_acesso"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }],
    newRecordDefaults: { tipo: "ENTRADA" },
    columnTypes: {
      id: "string",
      carro_id: "string",
      tipo: "string",
      numero: "string",
      serie: "string",
      chave_acesso: "string",
      data_emissao: "date",
      valor: "number",
      arquivo_id: "string",
      created_at: "date",
      updated_at: "date"
    }
  }),
  pericias: defineGridTableConfig("pericias", {
    label: "Perícias",
    primaryKey: "id",
    // Criada ao classificar o arquivo "Perícia"; refeita = novo registro.
    defaultHeader: ["id", "carro_id", "status", "data_pericia", "autorizada", "hodometro", "observacao", "created_at", "updated_at"],
    excludedColumns: ["arquivo_id"],
    editableColumns: ["carro_id", "status", "data_pericia", "autorizada", "hodometro", "observacao"],
    formColumns: ["carro_id", "status", "data_pericia", "autorizada", "hodometro", "observacao"],
    searchableColumns: ["autorizada", "observacao"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }],
    columnTypes: {
      id: "string",
      carro_id: "string",
      status: "string",
      data_pericia: "date",
      autorizada: "string",
      hodometro: "number",
      observacao: "string",
      arquivo_id: "string",
      created_at: "date",
      updated_at: "date"
    }
  }),
  revisoes: defineGridTableConfig("revisoes", {
    label: "Revisões",
    primaryKey: "carro_id",
    // 1 por veículo. placa e situacao são calculadas (lib/domain/revisoes/grid).
    defaultHeader: [
      "carro_id",
      "placa",
      "situacao",
      "garantia_tipo",
      "garantia_situacao",
      "garantia_ativada_em",
      "garantia_ativada_km",
      "ultima_revisao_em",
      "ultima_revisao_km",
      "proxima_revisao_em",
      "proxima_revisao_km",
      "observacao",
      "created_at",
      "updated_at"
    ],
    virtualColumns: ["placa", "situacao"],
    editableColumns: [
      "carro_id",
      "garantia_tipo",
      "garantia_situacao",
      "garantia_ativada_em",
      "garantia_ativada_km",
      "ultima_revisao_em",
      "ultima_revisao_km",
      "proxima_revisao_em",
      "proxima_revisao_km",
      "observacao"
    ],
    formColumns: [
      "carro_id",
      "garantia_tipo",
      "garantia_situacao",
      "garantia_ativada_em",
      "garantia_ativada_km",
      "ultima_revisao_em",
      "ultima_revisao_km",
      "proxima_revisao_em",
      "proxima_revisao_km",
      "observacao"
    ],
    searchableColumns: ["observacao"],
    lockedColumns: ["carro_id", "placa", "situacao", "created_at", "updated_at"],
    defaultSort: [{ column: "proxima_revisao_em", dir: "asc" }],
    // Nada pré-escolhido: o veículo e a garantia são informados por quem cadastra.
    newRecordDefaults: { carro_id: "", garantia_tipo: "", garantia_situacao: "" },
    columnTypes: {
      carro_id: "string",
      placa: "string",
      situacao: "string",
      garantia_tipo: "string",
      garantia_situacao: "string",
      garantia_ativada_em: "date",
      garantia_ativada_km: "number",
      ultima_revisao_em: "date",
      ultima_revisao_km: "number",
      proxima_revisao_em: "date",
      proxima_revisao_km: "number",
      observacao: "string",
      created_at: "date",
      updated_at: "date"
    }
  }),
  remetentes: defineGridTableConfig("remetentes", {
    label: "Fornecedores",
    primaryKey: "id",
    defaultHeader: ["id", "nome", "cpf_cnpj", "contato", "endereco", "is_active", "created_at", "updated_at"],
    editableColumns: ["nome", "cpf_cnpj", "contato", "endereco", "is_active"],
    formColumns: ["nome", "cpf_cnpj", "contato", "endereco", "is_active"],
    searchableColumns: ["nome", "cpf_cnpj", "contato", "endereco"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "nome", dir: "asc" }]
  }),
  responsaveis_virado: defineGridTableConfig("responsaveis_virado", {
    label: "Responsáveis (CRLV virado)",
    primaryKey: "id",
    // Titular em nome de quem o CRLV foi virado. Nome e CPF/CNPJ obrigatórios;
    // CPF/CNPJ só dígitos e único (o OCR do CRLV acha o titular por ele).
    defaultHeader: ["id", "nome", "cpf_cnpj", "created_at", "updated_at"],
    editableColumns: ["nome", "cpf_cnpj"],
    formColumns: ["nome", "cpf_cnpj"],
    searchableColumns: ["nome", "cpf_cnpj"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "nome", dir: "asc" }],
    columnTypes: { id: "string", nome: "string", cpf_cnpj: "string", created_at: "date", updated_at: "date" }
  }),
  controle_envelopes: defineGridTableConfig("controle_envelopes", {
    label: "Controle de Envelopes",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "carro_id",
      "item",
      "status",
      "usuario_auth_user_id",
      "observacao",
      "retirado_em",
      "devolvido_em",
      "created_at"
    ],
    editableColumns: ["carro_id", "item", "observacao"],
    formColumns: ["carro_id", "item", "observacao"],
    searchableColumns: ["carro_id", "item", "status", "observacao"],
    lockedColumns: ["id", "created_at", "updated_at", "retirado_em", "devolvido_em", "status", "usuario_auth_user_id"],
    defaultSort: [{ column: "retirado_em", dir: "desc" }]
  }),
  observacoes: defineGridTableConfig("observacoes", {
    label: "Observacoes (Post-its)",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "carro_id",
      "tipo",
      "texto",
      "status",
      "autor_auth_user_id",
      "created_at",
      "resolvido_em"
    ],
    editableColumns: ["carro_id", "tipo", "texto"],
    formColumns: ["carro_id", "tipo", "texto"],
    searchableColumns: ["carro_id", "tipo", "texto", "status"],
    lockedColumns: ["id", "created_at", "updated_at", "resolvido_em", "status", "autor_auth_user_id"],
    defaultSort: [{ column: "created_at", dir: "desc" }]
  }),
  modelos: defineGridTableConfig("modelos", {
    label: "Modelos",
    primaryKey: "id",
    defaultHeader: ["id", "modelo", "codigo_oficial", "created_at", "updated_at"],
    formColumns: ["modelo", "codigo_oficial"],
    searchableColumns: ["modelo", "codigo_oficial"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "modelo", dir: "asc" }],
    columnTypes: {
      id: "string",
      modelo: "string",
      codigo_oficial: "string",
      created_at: "date",
      updated_at: "date"
    }
  }),
  finalizados: defineGridTableConfig("finalizados", {
    label: "Finalizados",
    primaryKey: "id",
    // Snapshot do veiculo apagado 90 dias apos a venda (mesmo id do carro).
    // Documentos ficam na pasta arquivada ate documentos_expiram_em (5 anos).
    defaultHeader: [
      "id",
      "placa",
      "modelo",
      "cor",
      "ano_fab",
      "ano_mod",
      "hodometro",
      "chassi",
      "renavam",
      "crv",
      "data_entrada",
      "origem",
      "valor_compra",
      "fornecedor_nome",
      "fornecedor_documento",
      "fornecedor_contato",
      "nota_entrada_numero",
      "data_venda",
      "data_entrega",
      "valor_venda",
      "valor_entrada",
      "forma_pagamento",
      "valor_financiamento",
      "banco_financiamento",
      "valor_seguro",
      "seguradora",
      "vendedor",
      "comprador_nome",
      "comprador_documento",
      "comprador_telefone",
      "comprador_email",
      "comprador_endereco",
      "nota_saida_numero",
      "origem_troca_carro_id",
      "carros_troca_ids",
      "documentos_expiram_em",
      "finalizado_em"
    ],
    excludedColumns: ["snapshot", "documentos_pasta_id", "nota_entrada_chave", "nota_saida_chave", "ano_ipva_pago", "created_at", "updated_at"],
    formColumns: [],
    searchableColumns: ["placa", "modelo", "chassi", "renavam", "comprador_nome", "comprador_documento", "fornecedor_nome", "vendedor"],
    lockedColumns: ["id", "created_at", "updated_at", "finalizado_em"],
    defaultSort: [{ column: "finalizado_em", dir: "desc" }],
    columnTypes: {
      id: "string",
      placa: "string",
      modelo: "string",
      cor: "string",
      ano_fab: "number",
      ano_mod: "number",
      hodometro: "number",
      chassi: "string",
      renavam: "string",
      crv: "string",
      data_entrada: "date",
      origem: "string",
      valor_compra: "number",
      fornecedor_nome: "string",
      fornecedor_documento: "string",
      fornecedor_contato: "string",
      nota_entrada_numero: "string",
      data_venda: "date",
      data_entrega: "date",
      valor_venda: "number",
      valor_entrada: "number",
      forma_pagamento: "string",
      valor_financiamento: "number",
      banco_financiamento: "string",
      valor_seguro: "number",
      seguradora: "string",
      vendedor: "string",
      comprador_nome: "string",
      comprador_documento: "string",
      comprador_telefone: "string",
      comprador_email: "string",
      comprador_endereco: "string",
      nota_saida_numero: "string",
      origem_troca_carro_id: "string",
      carros_troca_ids: "unknown",
      documentos_expiram_em: "date",
      finalizado_em: "date",
      created_at: "date",
      updated_at: "date"
    }
  }),
  grupos_repetidos: defineGridTableConfig("grupos_repetidos", {
    label: "Repetidos Grupos",
    primaryKey: "grupo_id",
    defaultHeader: [
      "grupo_id",
      "modelo_id",
      "cor",
      "ano_mod",
      "ano_fab",
      "caracteristicas_visuais_resumo",
      "preco_original",
      "preco_min",
      "preco_max",
      "hodometro_min",
      "hodometro_max",
      "qtde",
      "atualizado_em",
      "created_at",
      "updated_at"
    ],
    formColumns: [],
    searchableColumns: ["grupo_id", "cor", "caracteristicas_visuais_resumo"],
    lockedColumns: ["grupo_id", "created_at", "updated_at", "atualizado_em"],
    defaultSort: [{ column: "qtde", dir: "desc" }]
  }),
  repetidos: defineGridTableConfig("repetidos", {
    label: "Repetidos",
    primaryKey: "carro_id",
    defaultHeader: ["carro_id", "grupo_id", "created_at", "updated_at"],
    formColumns: [],
    searchableColumns: ["carro_id", "grupo_id"],
    lockedColumns: ["carro_id", "grupo_id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }]
  }),
  caracteristicas_tecnicas: defineGridTableConfig("caracteristicas_tecnicas", {
    label: "Caracteristicas Tecnicas",
    primaryKey: "id",
    defaultHeader: ["id", "caracteristica", "created_at", "updated_at"],
    formColumns: ["caracteristica"],
    searchableColumns: ["caracteristica"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "caracteristica", dir: "asc" }]
  }),
  caracteristicas_visuais: defineGridTableConfig("caracteristicas_visuais", {
    label: "Caracteristicas Visuais",
    primaryKey: "id",
    defaultHeader: ["id", "caracteristica", "created_at", "updated_at"],
    formColumns: ["caracteristica"],
    searchableColumns: ["caracteristica"],
    lockedColumns: ["id", "created_at", "updated_at"],
    defaultSort: [{ column: "caracteristica", dir: "asc" }]
  }),
  carro_caracteristicas_tecnicas: defineGridTableConfig("carro_caracteristicas_tecnicas", {
    label: "Carro x Caracteristicas Tecnicas",
    primaryKey: "__row_id",
    defaultHeader: ["carro_id", "caracteristica_id", "created_at", "updated_at"],
    formColumns: ["carro_id", "caracteristica_id"],
    searchableColumns: ["carro_id", "caracteristica_id"],
    lockedColumns: ["__row_id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }]
  }),
  carro_caracteristicas_visuais: defineGridTableConfig("carro_caracteristicas_visuais", {
    label: "Carro x Caracteristicas Visuais",
    primaryKey: "__row_id",
    defaultHeader: ["carro_id", "caracteristica_id", "created_at", "updated_at"],
    formColumns: ["carro_id", "caracteristica_id"],
    searchableColumns: ["carro_id", "caracteristica_id"],
    lockedColumns: ["__row_id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }]
  }),
  usuarios_acesso: defineGridTableConfig("usuarios_acesso", {
    label: "Usuarios de Acesso",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "auth_user_id",
      "nome",
      "email",
      "cargo",
      "status",
      "foto",
      "obs",
      "ultimo_login",
      "aprovado_em",
      "created_at",
      "updated_at"
    ],
    formColumns: [],
    searchableColumns: ["nome", "email", "cargo", "status"],
    lockedColumns: ["id", "auth_user_id", "created_at", "updated_at"],
    defaultSort: [{ column: "created_at", dir: "desc" }]
  }),
  lookup_locations: defineGridTableConfig("lookup_locations", {
    label: "Lookup Locations",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_sale_statuses: defineGridTableConfig("lookup_sale_statuses", {
    label: "Lookup Sale Statuses",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_announcement_statuses: defineGridTableConfig("lookup_announcement_statuses", {
    label: "Lookup Announcement Statuses",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_vehicle_states: defineGridTableConfig("lookup_vehicle_states", {
    label: "Lookup Vehicle States",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_user_roles: defineGridTableConfig("lookup_user_roles", {
    label: "Lookup User Roles",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_user_statuses: defineGridTableConfig("lookup_user_statuses", {
    label: "Lookup User Statuses",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  lookup_audit_actions: defineGridTableConfig("lookup_audit_actions", {
    label: "Lookup Audit Actions",
    primaryKey: "code",
    defaultHeader: ["code", "name", "description", "is_active", "sort_order", "created_at", "updated_at"],
    editableColumns: ["code", "name", "description", "is_active", "sort_order"],
    formColumns: ["code", "name", "description", "is_active", "sort_order"],
    searchableColumns: ["code", "name", "description"],
    lockedColumns: ["code", "created_at", "updated_at"],
    defaultSort: [{ column: "sort_order", dir: "asc" }]
  }),
  log_alteracoes: defineGridTableConfig("log_alteracoes", {
    label: "Log de Alteracoes",
    primaryKey: "id",
    defaultHeader: [
      "id",
      "tabela",
      "pk",
      "acao",
      "autor",
      "autor_cargo",
      "autor_email",
      "em_lote",
      "lote_id",
      "detalhes",
      "data_hora",
      "created_at"
    ],
    formColumns: [],
    searchableColumns: ["tabela", "pk", "acao", "autor", "autor_email"],
    lockedColumns: ["id", "created_at", "data_hora"],
    defaultSort: [{ column: "data_hora", dir: "desc" }]
  })
};

export function getGridTableConfig(table: string): GridTableConfig | null {
  if (!(table in GRID_TABLES)) {
    return null;
  }

  return GRID_TABLES[table as GridTableName];
}

export function listGridTableConfigs() {
  return Object.values(GRID_TABLES);
}

export type GridSortRule = {
  column: string;
  dir: "asc" | "desc";
};

export type GridFilters = Record<string, string>;

export function parseGridSort(raw: string | null): GridSortRule[] {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as Array<{ column?: string; dir?: string }>;
    return parsed
      .filter((item) => typeof item.column === "string" && (item.dir === "asc" || item.dir === "desc"))
      .map((item) => ({
        column: item.column as string,
        dir: item.dir as "asc" | "desc"
      }));
  } catch {
    return [];
  }
}

export function parseGridFilters(raw: string | null): GridFilters {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const output: GridFilters = {};

    for (const [column, value] of Object.entries(parsed)) {
      if (typeof value === "string") {
        output[column] = value.trim();
      }
    }

    return output;
  } catch {
    return {};
  }
}
