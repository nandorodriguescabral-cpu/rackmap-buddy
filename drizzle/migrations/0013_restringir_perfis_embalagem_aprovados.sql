ALTER POLICY "Usuários autenticados podem consultar perfis"
ON public.caixas_fechadas_perfil_embalagem
TO authenticated
USING (private.is_approved((select auth.uid())));

ALTER POLICY "Usuários autenticados podem cadastrar perfis"
ON public.caixas_fechadas_perfil_embalagem
TO authenticated
WITH CHECK (private.is_approved((select auth.uid())));

ALTER POLICY "Usuários autenticados podem atualizar perfis"
ON public.caixas_fechadas_perfil_embalagem
TO authenticated
USING (private.is_approved((select auth.uid())))
WITH CHECK (private.is_approved((select auth.uid())));