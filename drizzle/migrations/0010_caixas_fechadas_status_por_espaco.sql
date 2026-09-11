CREATE TABLE public.caixas_fechadas_espacos (
  sheet_row integer PRIMARY KEY,
  endereco text NOT NULL,
  rack text NOT NULL,
  linha text NOT NULL,
  coluna text NOT NULL,
  slot integer NOT NULL,
  status_fisico text NOT NULL DEFAULT 'livre',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT caixas_fechadas_espacos_status_check CHECK (status_fisico IN ('livre', 'ocupada', 'cheia'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.caixas_fechadas_espacos TO authenticated;
GRANT ALL ON public.caixas_fechadas_espacos TO service_role;

ALTER TABLE public.caixas_fechadas_espacos ENABLE ROW LEVEL SECURITY;

CREATE POLICY caixas_fechadas_espacos_select ON public.caixas_fechadas_espacos
  FOR SELECT TO authenticated
  USING (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_espacos_insert ON public.caixas_fechadas_espacos
  FOR INSERT TO authenticated
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_espacos_update ON public.caixas_fechadas_espacos
  FOR UPDATE TO authenticated
  USING (private.is_approved(auth.uid()))
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_espacos_delete ON public.caixas_fechadas_espacos
  FOR DELETE TO authenticated
  USING (private.is_approved(auth.uid()));

CREATE INDEX caixas_fechadas_espacos_endereco_idx
  ON public.caixas_fechadas_espacos (endereco);

CREATE INDEX caixas_fechadas_espacos_status_idx
  ON public.caixas_fechadas_espacos (status_fisico);

INSERT INTO public.caixas_fechadas_espacos (sheet_row, endereco, rack, linha, coluna, slot, status_fisico)
SELECT sheet_row, endereco, rack, linha, coluna, slot,
       CASE WHEN coalesce(sku, '') <> '' THEN 'ocupada' ELSE 'livre' END
FROM public.caixas_fechadas
ON CONFLICT (sheet_row) DO NOTHING;

ALTER PUBLICATION supabase_realtime ADD TABLE public.caixas_fechadas_espacos;
-- fim
