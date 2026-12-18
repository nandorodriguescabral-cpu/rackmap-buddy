CREATE TABLE IF NOT EXISTS public.caixas_fechadas_perfil_embalagem (
  sku text PRIMARY KEY,
  altura text NOT NULL CHECK (altura IN ('alta', 'baixa')),
  peso text NOT NULL CHECK (peso IN ('pesada', 'leve')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.caixas_fechadas_perfil_embalagem ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.caixas_fechadas_perfil_embalagem TO authenticated;

DROP POLICY IF EXISTS "Usuários autenticados podem consultar perfis de embalagem" ON public.caixas_fechadas_perfil_embalagem;
CREATE POLICY "Usuários autenticados podem consultar perfis de embalagem"
ON public.caixas_fechadas_perfil_embalagem FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "Usuários autenticados podem cadastrar perfis de embalagem" ON public.caixas_fechadas_perfil_embalagem;
CREATE POLICY "Usuários autenticados podem cadastrar perfis de embalagem"
ON public.caixas_fechadas_perfil_embalagem FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Usuários autenticados podem atualizar perfis de embalagem" ON public.caixas_fechadas_perfil_embalagem;
CREATE POLICY "Usuários autenticados podem atualizar perfis de embalagem"
ON public.caixas_fechadas_perfil_embalagem FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);
