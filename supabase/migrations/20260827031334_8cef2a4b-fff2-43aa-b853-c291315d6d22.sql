ALTER TABLE public.pp_posicoes
  ADD COLUMN IF NOT EXISTS rua text,
  ADD COLUMN IF NOT EXISTS estrutura text,
  ADD COLUMN IF NOT EXISTS rack text,
  ADD COLUMN IF NOT EXISTS linha text,
  ADD COLUMN IF NOT EXISTS coluna text;