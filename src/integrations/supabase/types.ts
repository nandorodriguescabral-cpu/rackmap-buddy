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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      base_snapshots: {
        Row: {
          created_at: string
          criado_por: string | null
          estoques: NonNullable<Json>
          id: string
          nome_arquivo: string
          total_skus: number
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          estoques?: NonNullable<Json>
          id?: string
          nome_arquivo?: string
          total_skus?: number
          usuario_nome?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          estoques?: NonNullable<Json>
          id?: string
          nome_arquivo?: string
          total_skus?: number
          usuario_nome?: string
        }
        Relationships: []
      }
      bases: {
        Row: {
          codigo_col: string
          header_row: number
          id: string
          importado_em: string
          importado_por: string | null
          nome_arquivo: string
          sheet_name: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          codigo_col?: string
          header_row?: number
          id: string
          importado_em?: string
          importado_por?: string | null
          nome_arquivo: string
          sheet_name?: string
          storage_path: string
        }
        Update: {
          codigo_col?: string
          header_row?: number
          id?: string
          importado_em?: string
          importado_por?: string | null
          nome_arquivo?: string
          sheet_name?: string
          storage_path?: string
        }
        Relationships: []
      }
      caixas_fechadas: {
        Row: {
          coluna: string
          descricao: string
          endereco: string
          linha: string
          rack: string
          responsavel: string
          reembalada: boolean
          quantidade_unidades_caixa: number | null
          sheet_row: number
          sku: string
          slot: number
          status: string
          updated_at: string
          updated_by: string | null
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          coluna: string
          descricao?: string
          endereco: string
          linha: string
          rack: string
          responsavel?: string
          reembalada?: boolean
          quantidade_unidades_caixa?: number | null
          sheet_row: number
          sku?: string
          slot: number
          status?: string
          updated_at?: string
          updated_by?: string | null
          validade?: string | null
        }
        Update: {
          coluna?: string
          descricao?: string
          endereco?: string
          linha?: string
          rack?: string
          responsavel?: string
          sheet_row?: number
          sku?: string
          slot?: number
          status?: string
          updated_at?: string
          updated_by?: string | null
          validade?: string | null
        }
        Relationships: []
      }
      caixas_fechadas_espacos: {
        Row: {
          coluna: string
          endereco: string
          linha: string
          rack: string
          sheet_row: number
          slot: number
          status_fisico: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          coluna: string
          endereco: string
          linha: string
          rack: string
          sheet_row: number
          slot: number
          status_fisico?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          coluna?: string
          endereco?: string
          linha?: string
          rack?: string
          sheet_row?: number
          slot?: number
          status_fisico?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      caixas_fechadas_perfil_embalagem: {
        Row: {
          altura: string
          peso: string
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          altura: string
          peso: string
          sku: string
          updated_at?: string
        }
        Update: {
          altura?: string
          peso?: string
          sku?: string
          updated_at?: string
        }
        Relationships: []
      }
      caixas_fechadas_posicoes: {
        Row: {
          coluna: string
          endereco: string
          linha: string
          rack: string
          status_fisico: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          coluna: string
          endereco: string
          linha: string
          rack: string
          status_fisico?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          coluna?: string
          endereco?: string
          linha?: string
          rack?: string
          status_fisico?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fontes: {
        Row: {
          ativa: boolean
          codigo_col: string
          header_row: number
          id: string
          importado_em: string | null
          importado_por: string | null
          nome_arquivo: string
          resumo: NonNullable<Json>
          sheet_name: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          codigo_col?: string
          header_row?: number
          id: string
          importado_em?: string | null
          importado_por?: string | null
          nome_arquivo?: string
          resumo?: NonNullable<Json>
          sheet_name?: string
          storage_path?: string
          updated_at?: string
        }
        Update: {
          ativa?: boolean
          codigo_col?: string
          header_row?: number
          id?: string
          importado_em?: string | null
          importado_por?: string | null
          nome_arquivo?: string
          resumo?: NonNullable<Json>
          sheet_name?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: []
      }
      historico: {
        Row: {
          acao: string
          created_at: string
          de_valor: string | null
          detalhes: NonNullable<Json>
          id: string
          para_valor: string | null
          reverte_id: string | null
          sku: string | null
          tipo: string
          user_id: string | null
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          created_at?: string
          de_valor?: string | null
          detalhes?: NonNullable<Json>
          id?: string
          para_valor?: string | null
          reverte_id?: string | null
          sku?: string | null
          tipo: string
          user_id?: string | null
          usuario_nome?: string
        }
        Update: {
          acao?: string
          created_at?: string
          de_valor?: string | null
          detalhes?: NonNullable<Json>
          id?: string
          para_valor?: string | null
          reverte_id?: string | null
          sku?: string | null
          tipo?: string
          user_id?: string | null
          usuario_nome?: string
        }
        Relationships: []
      }
      importacoes: {
        Row: {
          alteracoes: number
          created_at: string
          erros: number
          id: string
          nome_arquivo: string
          novos: number
          removidos: number
          status: string
          tipo_base: string
          total_registros: number
          user_id: string | null
          usuario_nome: string
          validos: number
        }
        ComputedFields: never
        Insert: {
          alteracoes?: number
          created_at?: string
          erros?: number
          id?: string
          nome_arquivo: string
          novos?: number
          removidos?: number
          status?: string
          tipo_base: string
          total_registros?: number
          user_id?: string | null
          usuario_nome?: string
          validos?: number
        }
        Update: {
          alteracoes?: number
          created_at?: string
          erros?: number
          id?: string
          nome_arquivo?: string
          novos?: number
          removidos?: number
          status?: string
          tipo_base?: string
          total_registros?: number
          user_id?: string | null
          usuario_nome?: string
          validos?: number
        }
        Relationships: []
      }
      layouts_internos: {
        Row: {
          coluna: string | null
          colunas: number
          created_at: string
          endereco: string
          id: string
          linha: string | null
          linhas: number
          posicao_id: string
          rack: string | null
          rua: string | null
          sincronizar: boolean
          subposicoes: NonNullable<Json>
          updated_at: string
          user_id: string | null
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          coluna?: string | null
          colunas?: number
          created_at?: string
          endereco?: string
          id?: string
          linha?: string | null
          linhas?: number
          posicao_id: string
          rack?: string | null
          rua?: string | null
          sincronizar?: boolean
          subposicoes?: NonNullable<Json>
          updated_at?: string
          user_id?: string | null
          usuario_nome?: string
        }
        Update: {
          coluna?: string | null
          colunas?: number
          created_at?: string
          endereco?: string
          id?: string
          linha?: string | null
          linhas?: number
          posicao_id?: string
          rack?: string | null
          rua?: string | null
          sincronizar?: boolean
          subposicoes?: NonNullable<Json>
          updated_at?: string
          user_id?: string | null
          usuario_nome?: string
        }
        Relationships: []
      }
      marca_regras: {
        Row: {
          ativa: boolean
          criado_em: string
          dominios: string[]
          formato_busca: string
          id: string
          marca: string
          pistas: string[]
          prefixo: string
          prioridade: number
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          criado_em?: string
          dominios?: string[]
          formato_busca?: string
          id?: string
          marca: string
          pistas?: string[]
          prefixo?: string
          prioridade?: number
        }
        Update: {
          ativa?: boolean
          criado_em?: string
          dominios?: string[]
          formato_busca?: string
          id?: string
          marca?: string
          pistas?: string[]
          prefixo?: string
          prioridade?: number
        }
        Relationships: []
      }
      marcas: {
        Row: {
          ativa: boolean
          created_at: string
          id: string
          nome: string
          palavras: string[]
          prioridade: number
          selo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          created_at?: string
          id?: string
          nome: string
          palavras?: string[]
          prioridade?: number
          selo: string
          updated_at?: string
        }
        Update: {
          ativa?: boolean
          created_at?: string
          id?: string
          nome?: string
          palavras?: string[]
          prioridade?: number
          selo?: string
          updated_at?: string
        }
        Relationships: []
      }
      movimentacoes: {
        Row: {
          created_at: string
          created_by: string | null
          data_movimentacao: string
          descricao: string
          id: string
          lote_id: string
          nome_arquivo: string
          quantidade: number
          quantidade_anterior: number
          quantidade_atual: number
          sku: string
          tipo: string
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data_movimentacao?: string
          descricao?: string
          id?: string
          lote_id: string
          nome_arquivo?: string
          quantidade?: number
          quantidade_anterior?: number
          quantidade_atual?: number
          sku: string
          tipo?: string
          usuario_nome?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data_movimentacao?: string
          descricao?: string
          id?: string
          lote_id?: string
          nome_arquivo?: string
          quantidade?: number
          quantidade_anterior?: number
          quantidade_atual?: number
          sku?: string
          tipo?: string
          usuario_nome?: string
        }
        Relationships: []
      }
      posicoes: {
        Row: {
          coluna: string
          estacao: string
          id: string
          linha: string
          rack: number
          sheet_row: number | null
          sku: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          coluna: string
          estacao: string
          id: string
          linha: string
          rack: number
          sheet_row?: number | null
          sku?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          coluna?: string
          estacao?: string
          id?: string
          linha?: string
          rack?: number
          sheet_row?: number | null
          sku?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      posicoes_dinamicas: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          coluna: number
          descricao: string
          linha: number
          posicao_id: string
          rack_id: string
          sku: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          coluna: number
          descricao?: string
          linha: number
          posicao_id: string
          rack_id: string
          sku?: string | null
          status?: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          coluna?: number
          descricao?: string
          linha?: number
          posicao_id?: string
          rack_id?: string
          sku?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "posicoes_dinamicas_rack_id_fkey"
            columns: ["rack_id"]
            isOneToOne: false
            referencedRelation: "racks_dinamicos"
            referencedColumns: ["id"]
          },
        ]
      }
      pp_itens: {
        Row: {
          caixas: number
          id: string
          posicao_id: string
          sku: string
          slot: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          caixas?: number
          id?: string
          posicao_id: string
          sku: string
          slot: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          caixas?: number
          id?: string
          posicao_id?: string
          sku?: string
          slot?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pp_itens_posicao_id_fkey"
            columns: ["posicao_id"]
            isOneToOne: false
            referencedRelation: "pp_posicoes"
            referencedColumns: ["id"]
          },
        ]
      }
      pp_posicoes: {
        Row: {
          coluna: string | null
          estrutura: string | null
          id: string
          label: string
          linha: string | null
          rack: string | null
          rua: string | null
          sheet_row: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coluna?: string | null
          estrutura?: string | null
          id: string
          label?: string
          linha?: string | null
          rack?: string | null
          rua?: string | null
          sheet_row?: number | null
          updated_at?: string
        }
        Update: {
          coluna?: string | null
          estrutura?: string | null
          id?: string
          label?: string
          linha?: string | null
          rack?: string | null
          rua?: string | null
          sheet_row?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      produto_imagens: {
        Row: {
          codigo_marca: string
          confianca: string
          descoberto_em: string | null
          erro: string
          fonte: string
          marca: string
          nome: string
          origem: string
          sku: string
          status: string
          tentativas: number
          url_imagem: string
          url_pagina: string
          url_thumb: string
          verificado_em: string
        }
        ComputedFields: never
        Insert: {
          codigo_marca?: string
          confianca?: string
          descoberto_em?: string | null
          erro?: string
          fonte?: string
          marca?: string
          nome?: string
          origem?: string
          sku: string
          status?: string
          tentativas?: number
          url_imagem?: string
          url_pagina?: string
          url_thumb?: string
          verificado_em?: string
        }
        Update: {
          codigo_marca?: string
          confianca?: string
          descoberto_em?: string | null
          erro?: string
          fonte?: string
          marca?: string
          nome?: string
          origem?: string
          sku?: string
          status?: string
          tentativas?: number
          url_imagem?: string
          url_pagina?: string
          url_thumb?: string
          verificado_em?: string
        }
        Relationships: []
      }
      produtos: {
        Row: {
          dados_extra: NonNullable<Json>
          descricao: string
          estoque: number | null
          sku: string
          unidades_por_caixa: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          dados_extra?: NonNullable<Json>
          descricao?: string
          estoque?: number | null
          sku: string
          unidades_por_caixa?: number | null
          updated_at?: string
        }
        Update: {
          dados_extra?: NonNullable<Json>
          descricao?: string
          estoque?: number | null
          sku?: string
          unidades_por_caixa?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          avatar_config: NonNullable<Json>
          colaborador_nome: string | null
          created_at: string
          email: string
          id: string
          nome: string
          status: string
          ultimo_acesso: string | null
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          avatar_config?: NonNullable<Json>
          colaborador_nome?: string | null
          created_at?: string
          email?: string
          id: string
          nome?: string
          status?: string
          ultimo_acesso?: string | null
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          avatar_config?: NonNullable<Json>
          colaborador_nome?: string | null
          created_at?: string
          email?: string
          id?: string
          nome?: string
          status?: string
          ultimo_acesso?: string | null
        }
        Relationships: []
      }
      racks_dinamicos: {
        Row: {
          atualizado_em: string
          colunas: number
          criado_em: string
          criado_por: string | null
          direcao: string
          id: string
          linhas: number
          nome: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          colunas?: number
          criado_em?: string
          criado_por?: string | null
          direcao?: string
          id: string
          linhas?: number
          nome: string
        }
        Update: {
          atualizado_em?: string
          colunas?: number
          criado_em?: string
          criado_por?: string | null
          direcao?: string
          id?: string
          linhas?: number
          nome?: string
        }
        Relationships: []
      }
      rascunhos: {
        Row: {
          created_at: string
          dados: NonNullable<Json>
          id: string
          nome: string
          status: string
          updated_at: string
          user_id: string | null
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          nome?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          usuario_nome?: string
        }
        Update: {
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          nome?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          usuario_nome?: string
        }
        Relationships: []
      }
      sgi_alocacoes: {
        Row: {
          codigo_completo: string
          descricao: string
          endereco: string
          id: string
          nivel: string | null
          payload: NonNullable<Json>
          posicao: string | null
          quantidade: number | null
          rack: string | null
          rua: string | null
          sincronizado_em: string
          situacao: string | null
          sku: string
        }
        ComputedFields: never
        Insert: {
          codigo_completo?: string
          descricao?: string
          endereco?: string
          id?: string
          nivel?: string | null
          payload?: NonNullable<Json>
          posicao?: string | null
          quantidade?: number | null
          rack?: string | null
          rua?: string | null
          sincronizado_em?: string
          situacao?: string | null
          sku: string
        }
        Update: {
          codigo_completo?: string
          descricao?: string
          endereco?: string
          id?: string
          nivel?: string | null
          payload?: NonNullable<Json>
          posicao?: string | null
          quantidade?: number | null
          rack?: string | null
          rua?: string | null
          sincronizado_em?: string
          situacao?: string | null
          sku?: string
        }
        Relationships: []
      }
      sgi_sync_execucoes: {
        Row: {
          atualizados: number
          created_at: string
          dispositivo: string
          duracao_ms: number
          erros: number
          id: string
          ignorados: number
          importados: number
          mensagem: string
          origem: string
          recebidos: number
          status: string
          token_id: string | null
          versao: string
        }
        ComputedFields: never
        Insert: {
          atualizados?: number
          created_at?: string
          dispositivo?: string
          duracao_ms?: number
          erros?: number
          id?: string
          ignorados?: number
          importados?: number
          mensagem?: string
          origem?: string
          recebidos?: number
          status?: string
          token_id?: string | null
          versao?: string
        }
        Update: {
          atualizados?: number
          created_at?: string
          dispositivo?: string
          duracao_ms?: number
          erros?: number
          id?: string
          ignorados?: number
          importados?: number
          mensagem?: string
          origem?: string
          recebidos?: number
          status?: string
          token_id?: string | null
          versao?: string
        }
        Relationships: []
      }
      sgi_sync_tokens: {
        Row: {
          ativo: boolean
          criado_em: string
          criado_por: string | null
          id: string
          prefixo: string
          revogado_em: string | null
          token_hash: string
          ultimo_uso_em: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: string
          prefixo?: string
          revogado_em?: string | null
          token_hash: string
          ultimo_uso_em?: string | null
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: string
          prefixo?: string
          revogado_em?: string | null
          token_hash?: string
          ultimo_uso_em?: string | null
        }
        Relationships: []
      }
      sku_marcas: {
        Row: {
          confianca: string
          created_at: string
          descricao_analisada: string
          marca_id: string | null
          marca_nome: string
          metodo: string
          revisado: boolean
          selo: string
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confianca?: string
          created_at?: string
          descricao_analisada?: string
          marca_id?: string | null
          marca_nome?: string
          metodo?: string
          revisado?: boolean
          selo?: string
          sku: string
          updated_at?: string
        }
        Update: {
          confianca?: string
          created_at?: string
          descricao_analisada?: string
          marca_id?: string | null
          marca_nome?: string
          metodo?: string
          revisado?: boolean
          selo?: string
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sku_marcas_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "marcas"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      versoes: {
        Row: {
          created_at: string
          descricao: string
          id: string
          numero: number
          snapshot: NonNullable<Json>
          user_id: string | null
          usuario_nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao?: string
          id?: string
          numero: number
          snapshot: NonNullable<Json>
          user_id?: string | null
          usuario_nome?: string
        }
        Update: {
          created_at?: string
          descricao?: string
          id?: string
          numero?: number
          snapshot?: NonNullable<Json>
          user_id?: string | null
          usuario_nome?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      listar_avatares_colaboradores: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_config: Json
          nome: string
        }[]
      }
      registrar_acesso: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
