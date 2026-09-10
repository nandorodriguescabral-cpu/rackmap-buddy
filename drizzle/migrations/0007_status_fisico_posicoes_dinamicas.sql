ALTER TABLE public.posicoes_dinamicas
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'livre';