DROP POLICY IF EXISTS caixas_fechadas_select ON public.caixas_fechadas;
DROP POLICY IF EXISTS caixas_fechadas_insert ON public.caixas_fechadas;
DROP POLICY IF EXISTS caixas_fechadas_update ON public.caixas_fechadas;
DROP POLICY IF EXISTS caixas_fechadas_delete ON public.caixas_fechadas;

CREATE POLICY caixas_fechadas_select ON public.caixas_fechadas
  FOR SELECT TO authenticated
  USING (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_insert ON public.caixas_fechadas
  FOR INSERT TO authenticated
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_update ON public.caixas_fechadas
  FOR UPDATE TO authenticated
  USING (private.is_approved(auth.uid()))
  WITH CHECK (private.is_approved(auth.uid()));

CREATE POLICY caixas_fechadas_delete ON public.caixas_fechadas
  FOR DELETE TO authenticated
  USING (private.is_approved(auth.uid()));