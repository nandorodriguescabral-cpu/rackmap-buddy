CREATE TABLE public.rascunhos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL DEFAULT 'Rascunho',
  status text NOT NULL DEFAULT 'aberto',
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id uuid,
  usuario_nome text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rascunhos TO authenticated;
GRANT ALL ON public.rascunhos TO service_role;

ALTER TABLE public.rascunhos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Aprovados leem rascunhos" ON public.rascunhos
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados criam rascunhos" ON public.rascunhos
  FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()) AND auth.uid() = user_id);
CREATE POLICY "Aprovados atualizam rascunhos" ON public.rascunhos
  FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados removem rascunhos" ON public.rascunhos
  FOR DELETE TO authenticated USING (private.is_approved(auth.uid()));

CREATE TRIGGER update_rascunhos_updated_at BEFORE UPDATE ON public.rascunhos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
