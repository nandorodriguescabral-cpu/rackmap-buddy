ALTER TABLE public.caixas_fechadas
  ADD COLUMN IF NOT EXISTS reembalada boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quantidade_unidades_caixa integer;

ALTER TABLE public.caixas_fechadas
  DROP CONSTRAINT IF EXISTS caixas_fechadas_quantidade_unidades_caixa_check;

ALTER TABLE public.caixas_fechadas
  ADD CONSTRAINT caixas_fechadas_quantidade_unidades_caixa_check
  CHECK (
    (reembalada = false AND quantidade_unidades_caixa IS NULL)
    OR
    (reembalada = true AND quantidade_unidades_caixa IS NOT NULL AND quantidade_unidades_caixa > 0)
  );
