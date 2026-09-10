CREATE TABLE public.racks_dinamicos (
  id text PRIMARY KEY,
  nome text NOT NULL,
  linhas integer NOT NULL DEFAULT 6,
  colunas integer NOT NULL DEFAULT 3,
  direcao text NOT NULL DEFAULT 'horizontal',
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.racks_dinamicos TO authenticated;
GRANT ALL ON public.racks_dinamicos TO service_role;
ALTER TABLE public.racks_dinamicos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "racks_dinamicos_select" ON public.racks_dinamicos FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "racks_dinamicos_insert" ON public.racks_dinamicos FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "racks_dinamicos_update" ON public.racks_dinamicos FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "racks_dinamicos_delete" ON public.racks_dinamicos FOR DELETE TO authenticated USING (private.is_approved(auth.uid()));

CREATE TABLE public.posicoes_dinamicas (
  rack_id text NOT NULL REFERENCES public.racks_dinamicos(id) ON DELETE CASCADE,
  posicao_id text NOT NULL,
  linha integer NOT NULL,
  coluna integer NOT NULL,
  sku text,
  descricao text NOT NULL DEFAULT '',
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rack_id, posicao_id)
);

CREATE INDEX posicoes_dinamicas_sku_idx ON public.posicoes_dinamicas (sku);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.posicoes_dinamicas TO authenticated;
GRANT ALL ON public.posicoes_dinamicas TO service_role;
ALTER TABLE public.posicoes_dinamicas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "posicoes_dinamicas_select" ON public.posicoes_dinamicas FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "posicoes_dinamicas_insert" ON public.posicoes_dinamicas FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "posicoes_dinamicas_update" ON public.posicoes_dinamicas FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "posicoes_dinamicas_delete" ON public.posicoes_dinamicas FOR DELETE TO authenticated USING (private.is_approved(auth.uid()));

CREATE TABLE public.base_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_arquivo text NOT NULL DEFAULT '',
  total_skus integer NOT NULL DEFAULT 0,
  estoques jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_por uuid,
  usuario_nome text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.base_snapshots TO authenticated;
GRANT ALL ON public.base_snapshots TO service_role;
ALTER TABLE public.base_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "base_snapshots_select" ON public.base_snapshots FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "base_snapshots_insert" ON public.base_snapshots FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));

CREATE TABLE public.movimentacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lote_id uuid NOT NULL,
  sku text NOT NULL,
  descricao text NOT NULL DEFAULT '',
  tipo text NOT NULL DEFAULT 'entrada',
  quantidade_anterior numeric NOT NULL DEFAULT 0,
  quantidade_atual numeric NOT NULL DEFAULT 0,
  quantidade numeric NOT NULL DEFAULT 0,
  data_movimentacao date NOT NULL DEFAULT current_date,
  nome_arquivo text NOT NULL DEFAULT '',
  usuario_nome text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX movimentacoes_lote_idx ON public.movimentacoes (lote_id);
CREATE INDEX movimentacoes_sku_idx ON public.movimentacoes (sku);
CREATE INDEX movimentacoes_data_idx ON public.movimentacoes (data_movimentacao DESC);

GRANT SELECT, INSERT ON public.movimentacoes TO authenticated;
GRANT ALL ON public.movimentacoes TO service_role;
ALTER TABLE public.movimentacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "movimentacoes_select" ON public.movimentacoes FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "movimentacoes_insert" ON public.movimentacoes FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));