CREATE TABLE public.caixas_fechadas (
  sheet_row integer PRIMARY KEY,
  endereco text NOT NULL,
  rack text NOT NULL,
  linha text NOT NULL,
  coluna text NOT NULL,
  slot smallint NOT NULL,
  sku text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  validade date,
  status text NOT NULL DEFAULT 'Disponivel',
  responsavel text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX caixas_fechadas_endereco_idx ON public.caixas_fechadas (endereco, slot);
CREATE INDEX caixas_fechadas_sku_idx ON public.caixas_fechadas (sku);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.caixas_fechadas TO authenticated;
GRANT ALL ON public.caixas_fechadas TO service_role;

ALTER TABLE public.caixas_fechadas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "caixas_fechadas_select" ON public.caixas_fechadas
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "caixas_fechadas_insert" ON public.caixas_fechadas
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "caixas_fechadas_update" ON public.caixas_fechadas
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);