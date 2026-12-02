// ARQUIVO GERADO — nao editar a mao.
// Origem: lib/supabase/database.types.ts (Relationships do typegen do Supabase).
// Regerar com: node scripts/generate-relations.mjs
import type { SheetKey } from "@/components/ui-grid/types";

export type GeneratedRelationRef = { table: SheetKey; keyColumn: string };

/**
 * Todas as FKs declaradas no banco, coluna -> tabela/coluna alvo, filtradas para
 * tabelas servidas pelo grid. Eh mesclado com overrides manuais em grid-rules.
 */
export const GENERATED_RELATION_BY_SHEET_COLUMN: Partial<Record<SheetKey, Record<string, GeneratedRelationRef>>> = {
  "anuncios": {
    "carro_id": { table: "carros", keyColumn: "id" },
    "estado_anuncio": { table: "lookup_announcement_statuses", keyColumn: "code" }
  },
  "carro_caracteristicas_tecnicas": {
    "caracteristica_id": { table: "caracteristicas_tecnicas", keyColumn: "id" },
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "carro_caracteristicas_visuais": {
    "caracteristica_id": { table: "caracteristicas_visuais", keyColumn: "id" },
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "carros": {
    "estado_anuncio": { table: "lookup_announcement_statuses", keyColumn: "code" },
    "estado_veiculo": { table: "lookup_vehicle_states", keyColumn: "code" },
    "estado_venda": { table: "lookup_sale_statuses", keyColumn: "code" },
    "local": { table: "lookup_locations", keyColumn: "code" },
    "modelo_id": { table: "modelos", keyColumn: "id" }
  },
  "controle_envelopes": {
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "documentos": {
    "carro_id": { table: "carros", keyColumn: "id" },
    "origem_finalizado_id": { table: "finalizados", keyColumn: "id" },
    "origem_venda_id": { table: "vendas", keyColumn: "id" },
    "remetente_id": { table: "remetentes", keyColumn: "id" },
    "responsavel_virado_id": { table: "responsaveis_virado", keyColumn: "id" }
  },
  "grupos_repetidos": {
    "modelo_id": { table: "modelos", keyColumn: "id" }
  },
  "log_alteracoes": {
    "acao": { table: "lookup_audit_actions", keyColumn: "code" },
    "autor_cargo": { table: "lookup_user_roles", keyColumn: "code" },
    "autor_usuario_id": { table: "usuarios_acesso", keyColumn: "id" }
  },
  "notas_fiscais": {
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "observacoes": {
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "pericias": {
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "repetidos": {
    "carro_id": { table: "carros", keyColumn: "id" },
    "grupo_id": { table: "grupos_repetidos", keyColumn: "grupo_id" }
  },
  "revisoes": {
    "carro_id": { table: "carros", keyColumn: "id" }
  },
  "usuarios_acesso": {
    "cargo": { table: "lookup_user_roles", keyColumn: "code" },
    "status": { table: "lookup_user_statuses", keyColumn: "code" }
  },
  "venda_entradas": {
    "carro_troca_finalizado_id": { table: "finalizados", keyColumn: "id" },
    "carro_troca_id": { table: "carros", keyColumn: "id" },
    "venda_id": { table: "vendas", keyColumn: "id" }
  },
  "vendas": {
    "carro_id": { table: "carros", keyColumn: "id" }
  }
};

/** Colunas que aceitam vazio (NULL) no banco, por tabela do grid: só nelas o form oferece "vazio". */
export const GENERATED_NULLABLE_COLUMNS_BY_SHEET: Partial<Record<SheetKey, readonly string[]>> = {
  "anuncios": ["descricao", "id_anuncio_legado", "placa_anunciado_repetido", "valor_anuncio"],
  "carros": ["ano_fab", "ano_ipva_pago", "ano_mod", "chassi", "codigo_nota_fiscal", "cor", "crv", "crv_codigo_seguranca", "data_venda", "estado_anuncio", "estado_veiculo", "foto_capa_id", "fotos_pasta_id", "garantia_fabrica", "hodometro", "placa_anunciado_repetido", "preco_original", "renavam", "revisado", "tem_chave_r", "tem_manual"],
  "controle_envelopes": ["devolvido_em", "observacao", "usuario_auth_user_id"],
  "documentos": ["envelope", "envelope_ordem", "estado_transferencia", "observacao", "origem", "origem_finalizado_id", "origem_venda_id", "remetente_id", "responsavel_virado_id", "valor_compra"],
  "finalizados": ["ano_fab", "ano_ipva_pago", "ano_mod", "banco_financiamento", "chassi", "comprador_documento", "comprador_email", "comprador_endereco", "comprador_nome", "comprador_telefone", "cor", "crv", "data_entrada", "data_entrega", "data_venda", "documentos_expiram_em", "documentos_pasta_id", "forma_pagamento", "fornecedor_contato", "fornecedor_documento", "fornecedor_nome", "hodometro", "nota_entrada_chave", "nota_entrada_numero", "nota_saida_chave", "nota_saida_numero", "origem", "origem_troca_carro_id", "renavam", "seguradora", "valor_compra", "valor_entrada", "valor_financiamento", "valor_seguro", "valor_venda", "vendedor"],
  "grupos_repetidos": ["ano_fab", "ano_mod", "hodometro_max", "hodometro_min", "preco_max", "preco_min", "preco_original"],
  "log_alteracoes": ["autor_cargo", "autor_email", "autor_usuario_id", "dados_anteriores", "dados_novos", "detalhes", "lote_id", "pk"],
  "lookup_announcement_statuses": ["description"],
  "lookup_audit_actions": ["description"],
  "lookup_locations": ["description"],
  "lookup_sale_statuses": ["description"],
  "lookup_user_roles": ["description"],
  "lookup_user_statuses": ["description"],
  "lookup_vehicle_states": ["description"],
  "modelos": ["codigo_oficial"],
  "notas_fiscais": ["arquivo_id", "chave_acesso", "data_emissao", "numero", "serie", "valor"],
  "observacoes": ["autor_auth_user_id", "carro_id", "feedback_solucao", "prazo", "resolvido_em", "titulo"],
  "pericias": ["arquivo_id", "autorizada", "data_pericia", "hodometro", "observacao", "status"],
  "remetentes": ["contato", "cpf_cnpj", "endereco"],
  "revisoes": ["garantia_ativada_em", "garantia_ativada_km", "garantia_situacao", "garantia_tipo", "observacao", "proxima_revisao_em", "proxima_revisao_km", "ultima_revisao_em", "ultima_revisao_km"],
  "usuarios_acesso": ["aprovado_em", "auth_user_id", "bio", "email", "foto", "obs", "telefone", "ultimo_login", "whatsapp_id"],
  "venda_entradas": ["carro_troca_finalizado_id", "carro_troca_id", "cartao_parcela_valor", "cartao_parcelas_qtde", "debitos", "debitos_valor", "descricao"],
  "vendas": ["canal_cliente", "cartao_parcela_valor", "cartao_parcelas_qtde", "comprador_cep", "comprador_cidade_estado", "comprador_documento", "comprador_email", "comprador_endereco", "comprador_nome", "comprador_rg", "comprador_telefone", "created_by_user_id", "data_entrega", "debitos", "debitos_valor", "desconto", "financ_banco", "financ_parcela_valor", "financ_parcelas_qtde", "financ_primeira_em", "financ_taxa_mensal", "financ_valor", "observacao", "seguro_apolice", "seguro_seguradora", "seguro_validade", "seguro_valor", "tipo_transferencia", "valor_entrada", "valor_total", "valor_transferencia"]
};
