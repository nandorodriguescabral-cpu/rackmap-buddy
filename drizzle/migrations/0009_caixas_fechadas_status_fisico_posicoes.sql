CREATE TABLE public.caixas_fechadas_posicoes (
  endereco text PRIMARY KEY,
  rack text NOT NULL,
  linha text NOT NULL,
  coluna text NOT NULL,
  status_fisico text NOT NULL DEFAULT 'livre',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT caixas_fechadas_posicoes_status_check CHECK (status_fisico IN ('livre', 'ocupada', 'cheia'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.caixas_fechadas_posicoes TO authenticated;
GRANT ALL ON public.caixas_fechadas_posicoes TO service_role;

ALTER TABLE public.caixas_fechadas_posicoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY caixas_fechadas_posicoes_select ON public.caixas_fechadas_posicoes
  FOR SELECT TO authenticated
  USING (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_posicoes_insert ON public.caixas_fechadas_posicoes
  FOR INSERT TO authenticated
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_posicoes_update ON public.caixas_fechadas_posicoes
  FOR UPDATE TO authenticated
  USING (private.is_approved(auth.uid()))
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_posicoes_delete ON public.caixas_fechadas_posicoes
  FOR DELETE TO authenticated
  USING (private.is_approved(auth.uid()));

CREATE INDEX caixas_fechadas_posicoes_status_idx
  ON public.caixas_fechadas_posicoes (status_fisico);

INSERT INTO public.caixas_fechadas_posicoes (endereco, rack, linha, coluna, status_fisico)
SELECT endereco, min(rack), min(linha), min(coluna),
       CASE WHEN bool_or(sku <> '') THEN 'ocupada' ELSE 'livre' END
FROM public.caixas_fechadas
GROUP BY endereco
ON CONFLICT (endereco) DO NOTHING;

ALTER PUBLICATION supabase_realtime ADD TABLE public.caixas_fechadas_posicoes;