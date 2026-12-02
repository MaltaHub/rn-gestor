export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      anuncios: {
        Row: {
          anuncio_legado: boolean
          carro_id: string
          created_at: string
          descricao: string | null
          estado_anuncio: string
          id: string
          id_anuncio_legado: string | null
          no_instagram: boolean
          placa_anunciado_repetido: string | null
          updated_at: string
          valor_anuncio: number | null
        }
        Insert: {
          anuncio_legado?: boolean
          carro_id: string
          created_at?: string
          descricao?: string | null
          estado_anuncio?: string
          id?: string
          id_anuncio_legado?: string | null
          no_instagram?: boolean
          placa_anunciado_repetido?: string | null
          updated_at?: string
          valor_anuncio?: number | null
        }
        Update: {
          anuncio_legado?: boolean
          carro_id?: string
          created_at?: string
          descricao?: string | null
          estado_anuncio?: string
          id?: string
          id_anuncio_legado?: string | null
          no_instagram?: boolean
          placa_anunciado_repetido?: string | null
          updated_at?: string
          valor_anuncio?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "anuncios_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anuncios_estado_anuncio_fkey"
            columns: ["estado_anuncio"]
            isOneToOne: false
            referencedRelation: "lookup_announcement_statuses"
            referencedColumns: ["code"]
          },
        ]
      }
      anuncios_insight_verifications: {
        Row: {
          anuncio_id: string
          insight_code: string
          verified_at: string
          verified_by: string | null
        }
        Insert: {
          anuncio_id: string
          insight_code: string
          verified_at?: string
          verified_by?: string | null
        }
        Update: {
          anuncio_id?: string
          insight_code?: string
          verified_at?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anuncios_insight_verifications_anuncio_id_fkey"
            columns: ["anuncio_id"]
            isOneToOne: false
            referencedRelation: "anuncios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anuncios_insight_verifications_anuncio_id_fkey"
            columns: ["anuncio_id"]
            isOneToOne: false
            referencedRelation: "anuncios_operational_insights"
            referencedColumns: ["anuncio_id"]
          },
          {
            foreignKeyName: "anuncios_insight_verifications_anuncio_id_fkey"
            columns: ["anuncio_id"]
            isOneToOne: false
            referencedRelation: "anuncios_price_insights"
            referencedColumns: ["anuncio_id"]
          },
          {
            foreignKeyName: "anuncios_insight_verifications_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      arquivo_automacao_config: {
        Row: {
          automation_key: string
          created_at: string
          display_field: string
          enabled: boolean
          repository_folder_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          automation_key: string
          created_at?: string
          display_field?: string
          enabled?: boolean
          repository_folder_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          automation_key?: string
          created_at?: string
          display_field?: string
          enabled?: boolean
          repository_folder_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "arquivo_automacao_config_repository_folder_id_fkey"
            columns: ["repository_folder_id"]
            isOneToOne: false
            referencedRelation: "arquivos_pastas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "arquivo_automacao_config_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      arquivo_automacao_folders: {
        Row: {
          archived_at: string | null
          automation_key: string
          automation_paused: boolean
          carro_id: string | null
          created_at: string
          entity_snapshot: Json
          folder_id: string
          id: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          automation_key: string
          automation_paused?: boolean
          carro_id?: string | null
          created_at?: string
          entity_snapshot?: Json
          folder_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          automation_key?: string
          automation_paused?: boolean
          carro_id?: string | null
          created_at?: string
          entity_snapshot?: Json
          folder_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "arquivo_automacao_folders_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "arquivo_automacao_folders_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "arquivos_pastas"
            referencedColumns: ["id"]
          },
        ]
      }
      arquivo_automacao_regras: {
        Row: {
          id: number
          regras: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          regras?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          regras?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "arquivo_automacao_regras_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      arquivos_arquivos: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          mime_type: string
          nome_arquivo: string
          pasta_id: string
          sort_order: number
          storage_path: string
          tamanho_bytes: number
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id?: string
          mime_type: string
          nome_arquivo: string
          pasta_id: string
          sort_order?: number
          storage_path: string
          tamanho_bytes: number
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          mime_type?: string
          nome_arquivo?: string
          pasta_id?: string
          sort_order?: number
          storage_path?: string
          tamanho_bytes?: number
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "arquivos_arquivos_pasta_id_fkey"
            columns: ["pasta_id"]
            isOneToOne: false
            referencedRelation: "arquivos_pastas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "arquivos_arquivos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      arquivos_pastas: {
        Row: {
          created_at: string
          created_by: string | null
          descricao: string | null
          id: string
          nome: string
          nome_slug: string
          parent_folder_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          nome: string
          nome_slug: string
          parent_folder_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          nome?: string
          nome_slug?: string
          parent_folder_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "arquivos_pastas_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "arquivos_pastas_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "arquivos_pastas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "arquivos_pastas_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_revisoes: {
        Row: {
          criado_em: string
          decidido_em: string | null
          decidido_por: string | null
          id: string
          motivos: string[]
          proposta: Json | null
          situacao: string
          texto: string
          usuario_id: string | null
        }
        Insert: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          id?: string
          motivos: string[]
          proposta?: Json | null
          situacao?: string
          texto: string
          usuario_id?: string | null
        }
        Update: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          id?: string
          motivos?: string[]
          proposta?: Json | null
          situacao?: string
          texto?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistente_revisoes_decidido_por_fkey"
            columns: ["decidido_por"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistente_revisoes_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      caracteristicas_tecnicas: {
        Row: {
          caracteristica: string
          created_at: string
          id: string
          updated_at: string
        }
        Insert: {
          caracteristica: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          caracteristica?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      caracteristicas_visuais: {
        Row: {
          caracteristica: string
          created_at: string
          id: string
          updated_at: string
        }
        Insert: {
          caracteristica: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          caracteristica?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      carro_caracteristicas_tecnicas: {
        Row: {
          caracteristica_id: string
          carro_id: string
          created_at: string
          updated_at: string
        }
        Insert: {
          caracteristica_id: string
          carro_id: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          caracteristica_id?: string
          carro_id?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carro_caracteristicas_tecnicas_caracteristica_id_fkey"
            columns: ["caracteristica_id"]
            isOneToOne: false
            referencedRelation: "caracteristicas_tecnicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carro_caracteristicas_tecnicas_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      carro_caracteristicas_visuais: {
        Row: {
          caracteristica_id: string
          carro_id: string
          created_at: string
          updated_at: string
        }
        Insert: {
          caracteristica_id: string
          carro_id: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          caracteristica_id?: string
          carro_id?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carro_caracteristicas_visuais_caracteristica_id_fkey"
            columns: ["caracteristica_id"]
            isOneToOne: false
            referencedRelation: "caracteristicas_visuais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carro_caracteristicas_visuais_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      carros: {
        Row: {
          ano_fab: number | null
          ano_ipva_pago: number | null
          ano_mod: number | null
          chassi: string | null
          codigo_nota_fiscal: string | null
          cor: string | null
          created_at: string
          crv: string | null
          crv_codigo_seguranca: string | null
          data_entrada: string
          data_venda: string | null
          em_estoque: boolean
          estado_anuncio: string | null
          estado_veiculo: string | null
          estado_venda: string
          foto_capa_id: string | null
          fotos_pasta_id: string | null
          garantia_fabrica: boolean | null
          hodometro: number | null
          id: string
          info_confirmada: Json
          local: string
          modelo_id: string
          os_supply_appscript_check: boolean
          participa_calculos: boolean
          placa: string
          placa_anunciado_repetido: string | null
          preco_original: number | null
          proposito: string
          renavam: string | null
          revisado: boolean | null
          tem_chave_r: boolean | null
          tem_fotos: boolean
          tem_manual: boolean | null
          tirou_fotos: boolean
          ultima_alteracao: string
          updated_at: string
        }
        Insert: {
          ano_fab?: number | null
          ano_ipva_pago?: number | null
          ano_mod?: number | null
          chassi?: string | null
          codigo_nota_fiscal?: string | null
          cor?: string | null
          created_at?: string
          crv?: string | null
          crv_codigo_seguranca?: string | null
          data_entrada?: string
          data_venda?: string | null
          em_estoque?: boolean
          estado_anuncio?: string | null
          estado_veiculo?: string | null
          estado_venda: string
          foto_capa_id?: string | null
          fotos_pasta_id?: string | null
          garantia_fabrica?: boolean | null
          hodometro?: number | null
          id?: string
          info_confirmada?: Json
          local: string
          modelo_id: string
          os_supply_appscript_check?: boolean
          participa_calculos?: boolean
          placa: string
          placa_anunciado_repetido?: string | null
          preco_original?: number | null
          proposito?: string
          renavam?: string | null
          revisado?: boolean | null
          tem_chave_r?: boolean | null
          tem_fotos?: boolean
          tem_manual?: boolean | null
          tirou_fotos?: boolean
          ultima_alteracao?: string
          updated_at?: string
        }
        Update: {
          ano_fab?: number | null
          ano_ipva_pago?: number | null
          ano_mod?: number | null
          chassi?: string | null
          codigo_nota_fiscal?: string | null
          cor?: string | null
          created_at?: string
          crv?: string | null
          crv_codigo_seguranca?: string | null
          data_entrada?: string
          data_venda?: string | null
          em_estoque?: boolean
          estado_anuncio?: string | null
          estado_veiculo?: string | null
          estado_venda?: string
          foto_capa_id?: string | null
          fotos_pasta_id?: string | null
          garantia_fabrica?: boolean | null
          hodometro?: number | null
          id?: string
          info_confirmada?: Json
          local?: string
          modelo_id?: string
          os_supply_appscript_check?: boolean
          participa_calculos?: boolean
          placa?: string
          placa_anunciado_repetido?: string | null
          preco_original?: number | null
          proposito?: string
          renavam?: string | null
          revisado?: boolean | null
          tem_chave_r?: boolean | null
          tem_fotos?: boolean
          tem_manual?: boolean | null
          tirou_fotos?: boolean
          ultima_alteracao?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carros_estado_anuncio_fkey"
            columns: ["estado_anuncio"]
            isOneToOne: false
            referencedRelation: "lookup_announcement_statuses"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "carros_estado_veiculo_fkey"
            columns: ["estado_veiculo"]
            isOneToOne: false
            referencedRelation: "lookup_vehicle_states"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "carros_estado_venda_fkey"
            columns: ["estado_venda"]
            isOneToOne: false
            referencedRelation: "lookup_sale_statuses"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "carros_local_fkey"
            columns: ["local"]
            isOneToOne: false
            referencedRelation: "lookup_locations"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "carros_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          actor_user_id: string | null
          created_at: string
          id: string
          kind: string
          message: string
          path: string | null
          request_id: string | null
          role: string | null
          source: string | null
          stack: string | null
          user_agent: string | null
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kind: string
          message: string
          path?: string | null
          request_id?: string | null
          role?: string | null
          source?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          message?: string
          path?: string | null
          request_id?: string | null
          role?: string | null
          source?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      controle_envelopes: {
        Row: {
          carro_id: string
          created_at: string
          devolvido_em: string | null
          id: string
          item: string
          observacao: string | null
          retirado_em: string
          status: string
          updated_at: string
          usuario_auth_user_id: string | null
        }
        Insert: {
          carro_id: string
          created_at?: string
          devolvido_em?: string | null
          id?: string
          item: string
          observacao?: string | null
          retirado_em?: string
          status?: string
          updated_at?: string
          usuario_auth_user_id?: string | null
        }
        Update: {
          carro_id?: string
          created_at?: string
          devolvido_em?: string | null
          id?: string
          item?: string
          observacao?: string | null
          retirado_em?: string
          status?: string
          updated_at?: string
          usuario_auth_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "controle_envelopes_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      documento_templates: {
        Row: {
          categoria: string | null
          conteudo: Json
          created_at: string
          created_by_user_id: string | null
          descricao: string | null
          id: string
          is_active: boolean
          titulo: string
          updated_at: string
          updated_by_user_id: string | null
        }
        Insert: {
          categoria?: string | null
          conteudo: Json
          created_at?: string
          created_by_user_id?: string | null
          descricao?: string | null
          id?: string
          is_active?: boolean
          titulo: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Update: {
          categoria?: string | null
          conteudo?: Json
          created_at?: string
          created_by_user_id?: string | null
          descricao?: string | null
          id?: string
          is_active?: boolean
          titulo?: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Relationships: []
      }
      documentos: {
        Row: {
          carro_id: string
          created_at: string
          envelope: string | null
          envelope_domain: string
          envelope_ordem: number | null
          estado_transferencia: string | null
          estado_transferencia_domain: string
          observacao: string | null
          origem: string | null
          origem_domain: string
          origem_finalizado_id: string | null
          origem_venda_id: string | null
          remetente_id: string | null
          responsavel_virado_id: string | null
          updated_at: string
          valor_compra: number | null
        }
        Insert: {
          carro_id: string
          created_at?: string
          envelope?: string | null
          envelope_domain?: string
          envelope_ordem?: never
          estado_transferencia?: string | null
          estado_transferencia_domain?: string
          observacao?: string | null
          origem?: string | null
          origem_domain?: string
          origem_finalizado_id?: string | null
          origem_venda_id?: string | null
          remetente_id?: string | null
          responsavel_virado_id?: string | null
          updated_at?: string
          valor_compra?: number | null
        }
        Update: {
          carro_id?: string
          created_at?: string
          envelope?: string | null
          envelope_domain?: string
          envelope_ordem?: never
          estado_transferencia?: string | null
          estado_transferencia_domain?: string
          observacao?: string | null
          origem?: string | null
          origem_domain?: string
          origem_finalizado_id?: string | null
          origem_venda_id?: string | null
          remetente_id?: string | null
          responsavel_virado_id?: string | null
          updated_at?: string
          valor_compra?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "documentos_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_envelope_lookups_fkey"
            columns: ["envelope_domain", "envelope"]
            isOneToOne: false
            referencedRelation: "lookups"
            referencedColumns: ["domain", "code"]
          },
          {
            foreignKeyName: "documentos_estado_transferencia_lookups_fkey"
            columns: ["estado_transferencia_domain", "estado_transferencia"]
            isOneToOne: false
            referencedRelation: "lookups"
            referencedColumns: ["domain", "code"]
          },
          {
            foreignKeyName: "documentos_origem_finalizado_id_fkey"
            columns: ["origem_finalizado_id"]
            isOneToOne: false
            referencedRelation: "finalizados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_origem_lookups_fkey"
            columns: ["origem_domain", "origem"]
            isOneToOne: false
            referencedRelation: "lookups"
            referencedColumns: ["domain", "code"]
          },
          {
            foreignKeyName: "documentos_origem_venda_id_fkey"
            columns: ["origem_venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_remetente_id_fkey"
            columns: ["remetente_id"]
            isOneToOne: false
            referencedRelation: "remetentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_responsavel_virado_id_fkey"
            columns: ["responsavel_virado_id"]
            isOneToOne: false
            referencedRelation: "responsaveis_virado"
            referencedColumns: ["id"]
          },
        ]
      }
      finalizados: {
        Row: {
          ano_fab: number | null
          ano_ipva_pago: number | null
          ano_mod: number | null
          banco_financiamento: string | null
          carros_troca_ids: string[]
          chassi: string | null
          comprador_documento: string | null
          comprador_email: string | null
          comprador_endereco: string | null
          comprador_nome: string | null
          comprador_telefone: string | null
          cor: string | null
          created_at: string
          crv: string | null
          data_entrada: string | null
          data_entrega: string | null
          data_venda: string | null
          documentos_expiram_em: string | null
          documentos_pasta_id: string | null
          finalizado_em: string
          forma_pagamento: string | null
          fornecedor_contato: string | null
          fornecedor_documento: string | null
          fornecedor_nome: string | null
          hodometro: number | null
          id: string
          modelo: string
          nota_entrada_chave: string | null
          nota_entrada_numero: string | null
          nota_saida_chave: string | null
          nota_saida_numero: string | null
          origem: string | null
          origem_troca_carro_id: string | null
          placa: string
          renavam: string | null
          seguradora: string | null
          snapshot: Json
          updated_at: string
          valor_compra: number | null
          valor_entrada: number | null
          valor_financiamento: number | null
          valor_seguro: number | null
          valor_venda: number | null
          vendedor: string | null
        }
        Insert: {
          ano_fab?: number | null
          ano_ipva_pago?: number | null
          ano_mod?: number | null
          banco_financiamento?: string | null
          carros_troca_ids?: string[]
          chassi?: string | null
          comprador_documento?: string | null
          comprador_email?: string | null
          comprador_endereco?: string | null
          comprador_nome?: string | null
          comprador_telefone?: string | null
          cor?: string | null
          created_at?: string
          crv?: string | null
          data_entrada?: string | null
          data_entrega?: string | null
          data_venda?: string | null
          documentos_expiram_em?: string | null
          documentos_pasta_id?: string | null
          finalizado_em?: string
          forma_pagamento?: string | null
          fornecedor_contato?: string | null
          fornecedor_documento?: string | null
          fornecedor_nome?: string | null
          hodometro?: number | null
          id: string
          modelo: string
          nota_entrada_chave?: string | null
          nota_entrada_numero?: string | null
          nota_saida_chave?: string | null
          nota_saida_numero?: string | null
          origem?: string | null
          origem_troca_carro_id?: string | null
          placa: string
          renavam?: string | null
          seguradora?: string | null
          snapshot?: Json
          updated_at?: string
          valor_compra?: number | null
          valor_entrada?: number | null
          valor_financiamento?: number | null
          valor_seguro?: number | null
          valor_venda?: number | null
          vendedor?: string | null
        }
        Update: {
          ano_fab?: number | null
          ano_ipva_pago?: number | null
          ano_mod?: number | null
          banco_financiamento?: string | null
          carros_troca_ids?: string[]
          chassi?: string | null
          comprador_documento?: string | null
          comprador_email?: string | null
          comprador_endereco?: string | null
          comprador_nome?: string | null
          comprador_telefone?: string | null
          cor?: string | null
          created_at?: string
          crv?: string | null
          data_entrada?: string | null
          data_entrega?: string | null
          data_venda?: string | null
          documentos_expiram_em?: string | null
          documentos_pasta_id?: string | null
          finalizado_em?: string
          forma_pagamento?: string | null
          fornecedor_contato?: string | null
          fornecedor_documento?: string | null
          fornecedor_nome?: string | null
          hodometro?: number | null
          id?: string
          modelo?: string
          nota_entrada_chave?: string | null
          nota_entrada_numero?: string | null
          nota_saida_chave?: string | null
          nota_saida_numero?: string | null
          origem?: string | null
          origem_troca_carro_id?: string | null
          placa?: string
          renavam?: string | null
          seguradora?: string | null
          snapshot?: Json
          updated_at?: string
          valor_compra?: number | null
          valor_entrada?: number | null
          valor_financiamento?: number | null
          valor_seguro?: number | null
          valor_venda?: number | null
          vendedor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finalizados_documentos_pasta_id_fkey"
            columns: ["documentos_pasta_id"]
            isOneToOne: false
            referencedRelation: "arquivos_pastas"
            referencedColumns: ["id"]
          },
        ]
      }
      grupos_repetidos: {
        Row: {
          ano_fab: number | null
          ano_mod: number | null
          atualizado_em: string
          caracteristicas_visuais_ids: string[]
          caracteristicas_visuais_resumo: string
          cor: string
          created_at: string
          grupo_id: string
          hodometro_max: number | null
          hodometro_min: number | null
          modelo_id: string
          preco_max: number | null
          preco_min: number | null
          preco_original: number | null
          qtde: number
          updated_at: string
        }
        Insert: {
          ano_fab?: number | null
          ano_mod?: number | null
          atualizado_em?: string
          caracteristicas_visuais_ids?: string[]
          caracteristicas_visuais_resumo?: string
          cor: string
          created_at?: string
          grupo_id?: string
          hodometro_max?: number | null
          hodometro_min?: number | null
          modelo_id: string
          preco_max?: number | null
          preco_min?: number | null
          preco_original?: number | null
          qtde?: number
          updated_at?: string
        }
        Update: {
          ano_fab?: number | null
          ano_mod?: number | null
          atualizado_em?: string
          caracteristicas_visuais_ids?: string[]
          caracteristicas_visuais_resumo?: string
          cor?: string
          created_at?: string
          grupo_id?: string
          hodometro_max?: number | null
          hodometro_min?: number | null
          modelo_id?: string
          preco_max?: number | null
          preco_min?: number | null
          preco_original?: number | null
          qtde?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupos_repetidos_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_consumo: {
        Row: {
          criado_em: string
          custo_usd: number
          duracao_ms: number
          id: string
          modelo: string
          ok: boolean
          origem: string
          tokens_entrada: number
          tokens_saida: number
          usuario_id: string | null
        }
        Insert: {
          criado_em?: string
          custo_usd?: number
          duracao_ms?: number
          id?: string
          modelo: string
          ok?: boolean
          origem: string
          tokens_entrada?: number
          tokens_saida?: number
          usuario_id?: string | null
        }
        Update: {
          criado_em?: string
          custo_usd?: number
          duracao_ms?: number
          id?: string
          modelo?: string
          ok?: boolean
          origem?: string
          tokens_entrada?: number
          tokens_saida?: number
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ia_consumo_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      log_alteracoes: {
        Row: {
          acao: string
          autor: string
          autor_cargo: string | null
          autor_email: string | null
          autor_usuario_id: string | null
          created_at: string
          dados_anteriores: Json | null
          dados_novos: Json | null
          data_hora: string
          detalhes: string | null
          em_lote: boolean
          id: string
          lote_id: string | null
          pk: string | null
          tabela: string
        }
        Insert: {
          acao: string
          autor?: string
          autor_cargo?: string | null
          autor_email?: string | null
          autor_usuario_id?: string | null
          created_at?: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          data_hora?: string
          detalhes?: string | null
          em_lote?: boolean
          id?: string
          lote_id?: string | null
          pk?: string | null
          tabela: string
        }
        Update: {
          acao?: string
          autor?: string
          autor_cargo?: string | null
          autor_email?: string | null
          autor_usuario_id?: string | null
          created_at?: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          data_hora?: string
          detalhes?: string | null
          em_lote?: boolean
          id?: string
          lote_id?: string | null
          pk?: string | null
          tabela?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_alteracoes_acao_fkey"
            columns: ["acao"]
            isOneToOne: false
            referencedRelation: "lookup_audit_actions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "log_alteracoes_autor_cargo_fkey"
            columns: ["autor_cargo"]
            isOneToOne: false
            referencedRelation: "lookup_user_roles"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "log_alteracoes_autor_usuario_id_fkey"
            columns: ["autor_usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      lookup_announcement_statuses: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_audit_actions: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_locations: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_sale_statuses: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_user_roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_user_statuses: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookup_vehicle_states: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      lookups: {
        Row: {
          code: string
          created_at: string
          description: string | null
          domain: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          domain: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          domain?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      metricas_api: {
        Row: {
          chamadas: number
          erros: number
          hora: string
          lentas: number
          max_ms: number
          metodo: string
          rota: string
          soma_ms: number
        }
        Insert: {
          chamadas?: number
          erros?: number
          hora: string
          lentas?: number
          max_ms?: number
          metodo: string
          rota: string
          soma_ms?: number
        }
        Update: {
          chamadas?: number
          erros?: number
          hora?: string
          lentas?: number
          max_ms?: number
          metodo?: string
          rota?: string
          soma_ms?: number
        }
        Relationships: []
      }
      modelos: {
        Row: {
          codigo_oficial: string | null
          created_at: string
          id: string
          modelo: string
          updated_at: string
        }
        Insert: {
          codigo_oficial?: string | null
          created_at?: string
          id?: string
          modelo: string
          updated_at?: string
        }
        Update: {
          codigo_oficial?: string | null
          created_at?: string
          id?: string
          modelo?: string
          updated_at?: string
        }
        Relationships: []
      }
      notas_fiscais: {
        Row: {
          arquivo_id: string | null
          carro_id: string
          chave_acesso: string | null
          created_at: string
          data_emissao: string | null
          id: string
          numero: string | null
          serie: string | null
          tipo: string
          updated_at: string
          valor: number | null
        }
        Insert: {
          arquivo_id?: string | null
          carro_id: string
          chave_acesso?: string | null
          created_at?: string
          data_emissao?: string | null
          id?: string
          numero?: string | null
          serie?: string | null
          tipo: string
          updated_at?: string
          valor?: number | null
        }
        Update: {
          arquivo_id?: string | null
          carro_id?: string
          chave_acesso?: string | null
          created_at?: string
          data_emissao?: string | null
          id?: string
          numero?: string | null
          serie?: string | null
          tipo?: string
          updated_at?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_arquivo_id_fkey"
            columns: ["arquivo_id"]
            isOneToOne: true
            referencedRelation: "arquivos_arquivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      observacoes: {
        Row: {
          autor_auth_user_id: string | null
          carro_id: string | null
          created_at: string
          feedback_solucao: string | null
          id: string
          prazo: string | null
          resolvido_em: string | null
          status: string
          texto: string
          tipo: string
          titulo: string | null
          updated_at: string
        }
        Insert: {
          autor_auth_user_id?: string | null
          carro_id?: string | null
          created_at?: string
          feedback_solucao?: string | null
          id?: string
          prazo?: string | null
          resolvido_em?: string | null
          status?: string
          texto: string
          tipo: string
          titulo?: string | null
          updated_at?: string
        }
        Update: {
          autor_auth_user_id?: string | null
          carro_id?: string | null
          created_at?: string
          feedback_solucao?: string | null
          id?: string
          prazo?: string | null
          resolvido_em?: string | null
          status?: string
          texto?: string
          tipo?: string
          titulo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "observacoes_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      ocr_templates: {
        Row: {
          ancoras: Json
          arquivo_exemplo_id: string | null
          ativo: boolean
          campos: Json
          created_at: string
          created_by: string | null
          exemplo_ocr: Json | null
          id: string
          marca_pronto: boolean
          modo_aplicacao: string
          nome: string
          tipo_documento: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          ancoras?: Json
          arquivo_exemplo_id?: string | null
          ativo?: boolean
          campos?: Json
          created_at?: string
          created_by?: string | null
          exemplo_ocr?: Json | null
          id?: string
          marca_pronto?: boolean
          modo_aplicacao?: string
          nome: string
          tipo_documento?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ancoras?: Json
          arquivo_exemplo_id?: string | null
          ativo?: boolean
          campos?: Json
          created_at?: string
          created_by?: string | null
          exemplo_ocr?: Json | null
          id?: string
          marca_pronto?: boolean
          modo_aplicacao?: string
          nome?: string
          tipo_documento?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ocr_templates_arquivo_exemplo_id_fkey"
            columns: ["arquivo_exemplo_id"]
            isOneToOne: false
            referencedRelation: "arquivos_arquivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocr_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocr_templates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      pericias: {
        Row: {
          arquivo_id: string | null
          autorizada: string | null
          carro_id: string
          created_at: string
          data_pericia: string | null
          hodometro: number | null
          id: string
          observacao: string | null
          status: string | null
          updated_at: string
        }
        Insert: {
          arquivo_id?: string | null
          autorizada?: string | null
          carro_id: string
          created_at?: string
          data_pericia?: string | null
          hodometro?: number | null
          id?: string
          observacao?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          arquivo_id?: string | null
          autorizada?: string | null
          carro_id?: string
          created_at?: string
          data_pericia?: string | null
          hodometro?: number | null
          id?: string
          observacao?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pericias_arquivo_id_fkey"
            columns: ["arquivo_id"]
            isOneToOne: true
            referencedRelation: "arquivos_arquivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pericias_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      playground_workbooks: {
        Row: {
          created_at: string
          revisao: number
          updated_at: string
          user_id: string
          workbook: Json
        }
        Insert: {
          created_at?: string
          revisao?: number
          updated_at?: string
          user_id: string
          workbook: Json
        }
        Update: {
          created_at?: string
          revisao?: number
          updated_at?: string
          user_id?: string
          workbook?: Json
        }
        Relationships: []
      }
      price_change_contexts: {
        Row: {
          column_name: string
          context: string
          created_at: string
          created_by: string | null
          id: string
          new_value: number | null
          old_value: number | null
          row_id: string
          table_name: string
        }
        Insert: {
          column_name: string
          context: string
          created_at?: string
          created_by?: string | null
          id?: string
          new_value?: number | null
          old_value?: number | null
          row_id: string
          table_name: string
        }
        Update: {
          column_name?: string
          context?: string
          created_at?: string
          created_by?: string | null
          id?: string
          new_value?: number | null
          old_value?: number | null
          row_id?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_change_contexts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      print_templates: {
        Row: {
          anchor_filter: Json | null
          config: Json
          created_at: string
          id: string
          sheet_key: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          anchor_filter?: Json | null
          config: Json
          created_at?: string
          id?: string
          sheet_key: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          anchor_filter?: Json | null
          config?: Json
          created_at?: string
          id?: string
          sheet_key?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_inscricoes: {
        Row: {
          auth: string
          criado_em: string
          endpoint: string
          id: string
          p256dh: string
          ultimo_envio_em: string | null
          user_agent: string | null
          usuario_id: string
        }
        Insert: {
          auth: string
          criado_em?: string
          endpoint: string
          id?: string
          p256dh: string
          ultimo_envio_em?: string | null
          user_agent?: string | null
          usuario_id: string
        }
        Update: {
          auth?: string
          criado_em?: string
          endpoint?: string
          id?: string
          p256dh?: string
          ultimo_envio_em?: string | null
          user_agent?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_inscricoes_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
      remetentes: {
        Row: {
          contato: string | null
          cpf_cnpj: string | null
          created_at: string
          endereco: string | null
          id: string
          is_active: boolean
          nome: string
          updated_at: string
        }
        Insert: {
          contato?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          is_active?: boolean
          nome: string
          updated_at?: string
        }
        Update: {
          contato?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          is_active?: boolean
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      repetidos: {
        Row: {
          carro_id: string
          created_at: string
          grupo_id: string
          updated_at: string
        }
        Insert: {
          carro_id: string
          created_at?: string
          grupo_id: string
          updated_at?: string
        }
        Update: {
          carro_id?: string
          created_at?: string
          grupo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repetidos_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repetidos_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupos_repetidos"
            referencedColumns: ["grupo_id"]
          },
        ]
      }
      responsaveis_virado: {
        Row: {
          cpf_cnpj: string
          created_at: string
          id: string
          nome: string
          updated_at: string
        }
        Insert: {
          cpf_cnpj: string
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          cpf_cnpj?: string
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      revisoes: {
        Row: {
          carro_id: string
          created_at: string
          garantia_ativada_em: string | null
          garantia_ativada_km: number | null
          garantia_situacao: string | null
          garantia_tipo: string | null
          observacao: string | null
          proxima_revisao_em: string | null
          proxima_revisao_km: number | null
          ultima_revisao_em: string | null
          ultima_revisao_km: number | null
          updated_at: string
        }
        Insert: {
          carro_id: string
          created_at?: string
          garantia_ativada_em?: string | null
          garantia_ativada_km?: number | null
          garantia_situacao?: string | null
          garantia_tipo?: string | null
          observacao?: string | null
          proxima_revisao_em?: string | null
          proxima_revisao_km?: number | null
          ultima_revisao_em?: string | null
          ultima_revisao_km?: number | null
          updated_at?: string
        }
        Update: {
          carro_id?: string
          created_at?: string
          garantia_ativada_em?: string | null
          garantia_ativada_km?: number | null
          garantia_situacao?: string | null
          garantia_tipo?: string | null
          observacao?: string | null
          proxima_revisao_em?: string | null
          proxima_revisao_km?: number | null
          ultima_revisao_em?: string | null
          ultima_revisao_km?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "revisoes_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios_acesso: {
        Row: {
          aprovado_em: string | null
          auth_user_id: string | null
          bio: string | null
          cargo: string
          created_at: string
          criado_em: string
          email: string | null
          foto: string | null
          id: string
          nome: string
          obs: string | null
          status: string
          telefone: string | null
          ultimo_login: string | null
          updated_at: string
          whatsapp_id: string | null
        }
        Insert: {
          aprovado_em?: string | null
          auth_user_id?: string | null
          bio?: string | null
          cargo: string
          created_at?: string
          criado_em?: string
          email?: string | null
          foto?: string | null
          id?: string
          nome: string
          obs?: string | null
          status: string
          telefone?: string | null
          ultimo_login?: string | null
          updated_at?: string
          whatsapp_id?: string | null
        }
        Update: {
          aprovado_em?: string | null
          auth_user_id?: string | null
          bio?: string | null
          cargo?: string
          created_at?: string
          criado_em?: string
          email?: string | null
          foto?: string | null
          id?: string
          nome?: string
          obs?: string | null
          status?: string
          telefone?: string | null
          ultimo_login?: string | null
          updated_at?: string
          whatsapp_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usuarios_acesso_cargo_fkey"
            columns: ["cargo"]
            isOneToOne: false
            referencedRelation: "lookup_user_roles"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "usuarios_acesso_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "lookup_user_statuses"
            referencedColumns: ["code"]
          },
        ]
      }
      venda_documentos: {
        Row: {
          carro_id: string
          categoria: string | null
          conteudo: Json
          created_at: string
          created_by_user_id: string | null
          id: string
          template_id: string | null
          titulo: string
          updated_at: string
          venda_id: string
        }
        Insert: {
          carro_id: string
          categoria?: string | null
          conteudo: Json
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          template_id?: string | null
          titulo: string
          updated_at?: string
          venda_id: string
        }
        Update: {
          carro_id?: string
          categoria?: string | null
          conteudo?: Json
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          template_id?: string | null
          titulo?: string
          updated_at?: string
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_documentos_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_documentos_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "documento_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_documentos_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_entradas: {
        Row: {
          carro_troca_finalizado_id: string | null
          carro_troca_id: string | null
          cartao_parcela_valor: number | null
          cartao_parcelas_qtde: number | null
          created_at: string
          debitos: string | null
          debitos_valor: number | null
          descricao: string | null
          id: string
          tipo: string
          updated_at: string
          valor: number
          venda_id: string
        }
        Insert: {
          carro_troca_finalizado_id?: string | null
          carro_troca_id?: string | null
          cartao_parcela_valor?: number | null
          cartao_parcelas_qtde?: number | null
          created_at?: string
          debitos?: string | null
          debitos_valor?: number | null
          descricao?: string | null
          id?: string
          tipo: string
          updated_at?: string
          valor: number
          venda_id: string
        }
        Update: {
          carro_troca_finalizado_id?: string | null
          carro_troca_id?: string | null
          cartao_parcela_valor?: number | null
          cartao_parcelas_qtde?: number | null
          created_at?: string
          debitos?: string | null
          debitos_valor?: number | null
          descricao?: string | null
          id?: string
          tipo?: string
          updated_at?: string
          valor?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_entradas_carro_troca_finalizado_id_fkey"
            columns: ["carro_troca_finalizado_id"]
            isOneToOne: false
            referencedRelation: "finalizados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_entradas_carro_troca_id_fkey"
            columns: ["carro_troca_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_entradas_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas: {
        Row: {
          canal_cliente: string | null
          canal_cliente_domain: string
          carro_id: string
          cartao_parcela_valor: number | null
          cartao_parcelas_qtde: number | null
          comprador_cep: string | null
          comprador_cidade_estado: string | null
          comprador_documento: string | null
          comprador_email: string | null
          comprador_endereco: string | null
          comprador_nome: string | null
          comprador_rg: string | null
          comprador_telefone: string | null
          created_at: string
          created_by_user_id: string | null
          data_entrega: string | null
          data_venda: string
          debitos: string | null
          debitos_valor: number | null
          desconto: number | null
          estado_venda: string
          estagio: string
          financ_banco: string | null
          financ_parcela_valor: number | null
          financ_parcelas_qtde: number | null
          financ_primeira_em: string | null
          financ_taxa_mensal: number | null
          financ_valor: number | null
          forma_pagamento: string
          id: string
          observacao: string | null
          seguro_apolice: string | null
          seguro_seguradora: string | null
          seguro_validade: string | null
          seguro_valor: number | null
          tipo_transferencia: string | null
          updated_at: string
          valor_entrada: number | null
          valor_total: number | null
          valor_transferencia: number | null
          vendedor_auth_user_id: string
        }
        Insert: {
          canal_cliente?: string | null
          canal_cliente_domain?: string
          carro_id: string
          cartao_parcela_valor?: number | null
          cartao_parcelas_qtde?: number | null
          comprador_cep?: string | null
          comprador_cidade_estado?: string | null
          comprador_documento?: string | null
          comprador_email?: string | null
          comprador_endereco?: string | null
          comprador_nome?: string | null
          comprador_rg?: string | null
          comprador_telefone?: string | null
          created_at?: string
          created_by_user_id?: string | null
          data_entrega?: string | null
          data_venda?: string
          debitos?: string | null
          debitos_valor?: number | null
          desconto?: number | null
          estado_venda?: string
          estagio?: string
          financ_banco?: string | null
          financ_parcela_valor?: number | null
          financ_parcelas_qtde?: number | null
          financ_primeira_em?: string | null
          financ_taxa_mensal?: number | null
          financ_valor?: number | null
          forma_pagamento: string
          id?: string
          observacao?: string | null
          seguro_apolice?: string | null
          seguro_seguradora?: string | null
          seguro_validade?: string | null
          seguro_valor?: number | null
          tipo_transferencia?: string | null
          updated_at?: string
          valor_entrada?: number | null
          valor_total?: number | null
          valor_transferencia?: number | null
          vendedor_auth_user_id: string
        }
        Update: {
          canal_cliente?: string | null
          canal_cliente_domain?: string
          carro_id?: string
          cartao_parcela_valor?: number | null
          cartao_parcelas_qtde?: number | null
          comprador_cep?: string | null
          comprador_cidade_estado?: string | null
          comprador_documento?: string | null
          comprador_email?: string | null
          comprador_endereco?: string | null
          comprador_nome?: string | null
          comprador_rg?: string | null
          comprador_telefone?: string | null
          created_at?: string
          created_by_user_id?: string | null
          data_entrega?: string | null
          data_venda?: string
          debitos?: string | null
          debitos_valor?: number | null
          desconto?: number | null
          estado_venda?: string
          estagio?: string
          financ_banco?: string | null
          financ_parcela_valor?: number | null
          financ_parcelas_qtde?: number | null
          financ_primeira_em?: string | null
          financ_taxa_mensal?: number | null
          financ_valor?: number | null
          forma_pagamento?: string
          id?: string
          observacao?: string | null
          seguro_apolice?: string | null
          seguro_seguradora?: string | null
          seguro_validade?: string | null
          seguro_valor?: number | null
          tipo_transferencia?: string | null
          updated_at?: string
          valor_entrada?: number | null
          valor_total?: number | null
          valor_transferencia?: number | null
          vendedor_auth_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendas_canal_cliente_lookups_fkey"
            columns: ["canal_cliente_domain", "canal_cliente"]
            isOneToOne: false
            referencedRelation: "lookups"
            referencedColumns: ["domain", "code"]
          },
          {
            foreignKeyName: "vendas_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_pedidos: {
        Row: {
          acao: string | null
          created_at: string
          detalhe: string | null
          id: string
          interpretado_por: string | null
          mensagem_id: string
          numero: string
          placa: string | null
          status: string
          texto: string | null
          usuario_id: string | null
        }
        Insert: {
          acao?: string | null
          created_at?: string
          detalhe?: string | null
          id?: string
          interpretado_por?: string | null
          mensagem_id: string
          numero: string
          placa?: string | null
          status?: string
          texto?: string | null
          usuario_id?: string | null
        }
        Update: {
          acao?: string | null
          created_at?: string
          detalhe?: string | null
          id?: string
          interpretado_por?: string | null
          mensagem_id?: string
          numero?: string
          placa?: string | null
          status?: string
          texto?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_pedidos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      anuncios_missing_reference: {
        Row: {
          ano_fab: number | null
          ano_mod: number | null
          carro_id: string | null
          cor: string | null
          criterio_referencia: string | null
          grid_row_id: string | null
          grupo_id: string | null
          insight_code: string | null
          insight_message: string | null
          local: string | null
          modelo_id: string | null
          origem_repetido: boolean | null
          placa: string | null
          preco_carro_atual: number | null
        }
        Relationships: []
      }
      anuncios_operational_insights: {
        Row: {
          anuncio_id: string | null
          carro_id: string | null
          delete_recommended: boolean | null
          has_group_duplicate_ads: boolean | null
          has_pending_action: boolean | null
          insight_code: string | null
          insight_message: string | null
          preco_carro_atual: number | null
          replace_recommended: boolean | null
          replacement_carro_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anuncios_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      anuncios_price_insights: {
        Row: {
          anuncio_id: string | null
          carro_id: string | null
          has_pending_action: boolean | null
          insight_code: string | null
          insight_message: string | null
          preco_carro_atual: number | null
          valor_anuncio: number | null
        }
        Relationships: [
          {
            foreignKeyName: "anuncios_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: true
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
      anuncios_referencia: {
        Row: {
          ano_fab: number | null
          ano_mod: number | null
          carro_id: string | null
          carros_grupo_qtde: number | null
          carros_mesmo_preco: number | null
          cor: string | null
          criterio_referencia: string | null
          grupo_id: string | null
          local: string | null
          modelo_id: string | null
          modelo_nome: string | null
          origem_repetido: boolean | null
          placa: string | null
          preco_original: number | null
        }
        Relationships: []
      }
      controle_envelopes_atual: {
        Row: {
          carro_id: string | null
          created_at: string | null
          id: string | null
          item: string | null
          observacao: string | null
          retirado_em: string | null
          status: string | null
          updated_at: string | null
          usuario_auth_user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "controle_envelopes_carro_id_fkey"
            columns: ["carro_id"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      dispatch_backup_payload: { Args: { payload: Json }; Returns: undefined }
      display_repetidos_cor: { Args: { p_cor: string }; Returns: string }
      fn_auditoria_b64: { Args: { p_valor: string }; Returns: string }
      fn_auditoria_retencao: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fn_auditoria_veiculo: {
        Args: { p_linha: Json; p_tabela: string }
        Returns: Json
      }
      fn_backup_link: {
        Args: Record<PropertyKey, never>
        Returns: {
          atualizado_em: string
          url: string
        }[]
      }
      fn_backup_link_definir: {
        Args: { p_url: string }
        Returns: {
          atualizado_em: string
          url: string
        }[]
      }
      fn_carros_confirmar_info: {
        Args: { p_alvo?: string; p_carro_id: string }
        Returns: {
          ano_fab: number | null
          ano_ipva_pago: number | null
          ano_mod: number | null
          chassi: string | null
          codigo_nota_fiscal: string | null
          cor: string | null
          created_at: string
          crv: string | null
          crv_codigo_seguranca: string | null
          data_entrada: string
          data_venda: string | null
          em_estoque: boolean
          estado_anuncio: string | null
          estado_veiculo: string | null
          estado_venda: string
          foto_capa_id: string | null
          fotos_pasta_id: string | null
          garantia_fabrica: boolean | null
          hodometro: number | null
          id: string
          info_confirmada: Json
          local: string
          modelo_id: string
          os_supply_appscript_check: boolean
          participa_calculos: boolean
          placa: string
          placa_anunciado_repetido: string | null
          preco_original: number | null
          proposito: string
          renavam: string | null
          revisado: boolean | null
          tem_chave_r: boolean | null
          tem_fotos: boolean
          tem_manual: boolean | null
          tirou_fotos: boolean
          ultima_alteracao: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "carros"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_carros_disponibilizar: {
        Args: { p_carro_id: string }
        Returns: undefined
      }
      fn_carros_recentes_do_usuario: {
        Args: { p_limite?: number; p_usuario_id: string }
        Returns: {
          carro_id: string
          ultimo: string
        }[]
      }
      fn_cpf_cnpj_valido: { Args: { p_doc: string }; Returns: boolean }
      fn_cron_token_valido: { Args: { p_token: string }; Returns: boolean }
      fn_disparar_finalizacao: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fn_documentos_parse_token: {
        Args: { p_carro_placa: string; p_filename: string }
        Returns: Json
      }
      fn_documentos_reparse_carro: {
        Args: { p_carro_id: string }
        Returns: undefined
      }
      fn_finalizacao_ativa: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      fn_finalizar_veiculo: { Args: { p_carro_id: string }; Returns: Json }
      fn_metricas_api_registrar: {
        Args: {
          p_erro: boolean
          p_metodo: string
          p_ms: number
          p_rota: string
        }
        Returns: undefined
      }
      fn_painel_metricas: { Args: Record<PropertyKey, never>; Returns: Json }
      fn_venda_entradas_substituir: {
        Args: { p_entradas: Json; p_venda_id: string }
        Returns: {
          carro_troca_finalizado_id: string | null
          carro_troca_id: string | null
          cartao_parcela_valor: number | null
          cartao_parcelas_qtde: number | null
          created_at: string
          debitos: string | null
          debitos_valor: number | null
          descricao: string | null
          id: string
          tipo: string
          updated_at: string
          valor: number
          venda_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "venda_entradas"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      fn_vendas_auto_finalizar: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fn_vendas_cancelar: {
        Args: { p_venda_id: string }
        Returns: {
          canal_cliente: string | null
          canal_cliente_domain: string
          carro_id: string
          cartao_parcela_valor: number | null
          cartao_parcelas_qtde: number | null
          comprador_cep: string | null
          comprador_cidade_estado: string | null
          comprador_documento: string | null
          comprador_email: string | null
          comprador_endereco: string | null
          comprador_nome: string | null
          comprador_rg: string | null
          comprador_telefone: string | null
          created_at: string
          created_by_user_id: string | null
          data_entrega: string | null
          data_venda: string
          debitos: string | null
          debitos_valor: number | null
          desconto: number | null
          estado_venda: string
          estagio: string
          financ_banco: string | null
          financ_parcela_valor: number | null
          financ_parcelas_qtde: number | null
          financ_primeira_em: string | null
          financ_taxa_mensal: number | null
          financ_valor: number | null
          forma_pagamento: string
          id: string
          observacao: string | null
          seguro_apolice: string | null
          seguro_seguradora: string | null
          seguro_validade: string | null
          seguro_valor: number | null
          tipo_transferencia: string | null
          updated_at: string
          valor_entrada: number | null
          valor_total: number | null
          valor_transferencia: number | null
          vendedor_auth_user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "vendas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_vendas_criar_v2: {
        Args: { p_entradas: Json; p_venda: Json }
        Returns: {
          canal_cliente: string | null
          canal_cliente_domain: string
          carro_id: string
          cartao_parcela_valor: number | null
          cartao_parcelas_qtde: number | null
          comprador_cep: string | null
          comprador_cidade_estado: string | null
          comprador_documento: string | null
          comprador_email: string | null
          comprador_endereco: string | null
          comprador_nome: string | null
          comprador_rg: string | null
          comprador_telefone: string | null
          created_at: string
          created_by_user_id: string | null
          data_entrega: string | null
          data_venda: string
          debitos: string | null
          debitos_valor: number | null
          desconto: number | null
          estado_venda: string
          estagio: string
          financ_banco: string | null
          financ_parcela_valor: number | null
          financ_parcelas_qtde: number | null
          financ_primeira_em: string | null
          financ_taxa_mensal: number | null
          financ_valor: number | null
          forma_pagamento: string
          id: string
          observacao: string | null
          seguro_apolice: string | null
          seguro_seguradora: string | null
          seguro_validade: string | null
          seguro_valor: number | null
          tipo_transferencia: string | null
          updated_at: string
          valor_entrada: number | null
          valor_total: number | null
          valor_transferencia: number | null
          vendedor_auth_user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "vendas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      grid_column_facets: {
        Args: { p_column: string; p_limit?: number; p_table: string }
        Returns: {
          n: number
          value: Json
        }[]
      }
      is_carro_disponivel_ou_novo: {
        Args: { p_estado_venda: string }
        Returns: boolean
      }
      is_carro_elegivel_calculo: {
        Args: {
          p_em_estoque: boolean
          p_estado_venda: string
          p_participa_calculos: boolean
        }
        Returns: boolean
      }
      normalize_business_token: { Args: { p_value: string }; Returns: string }
      normalize_repetidos_cor: { Args: { p_cor: string }; Returns: string }
      refresh_anuncios_reference_projection: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_repetidos_projection: {
        Args: Record<PropertyKey, never>
        Returns: {
          grupos_repetidos: number
          registros_repetidos: number
        }[]
      }
      refresh_repetidos_projection_for_carro: {
        Args: { p_carro_id: string }
        Returns: {
          grupos_repetidos: number
          registros_repetidos: number
        }[]
      }
      refresh_repetidos_projection_group: {
        Args: {
          p_ano_fab: number
          p_ano_mod: number
          p_cor: string
          p_modelo_id: string
        }
        Returns: {
          grupos_repetidos: number
          registros_repetidos: number
        }[]
      }
      resolve_carro_estado_anuncio: {
        Args: { p_carro_id: string }
        Returns: string
      }
      resolve_carro_placa_anunciado_repetido: {
        Args: { p_carro_id: string }
        Returns: string
      }
      resolve_carro_repetido_grupo_id: {
        Args: { p_carro_id: string }
        Returns: string
      }
      sync_carros_estado_anuncio: {
        Args: { p_carro_ids?: string[] }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
