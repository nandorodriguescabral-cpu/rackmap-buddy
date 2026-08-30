CREATE TABLE public.layouts_internos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posicao_id text NOT NULL UNIQUE,
  endereco text NOT NULL DEFAULT '',
  rua text,
  rack text,
  linha text,
  coluna text,
  linhas integer NOT NULL DEFAULT 3,
  colunas integer NOT NULL DEFAULT 4,
  sincronizar boolean NOT NULL DEFAULT false,
  subposicoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  user_id uuid,
  usuario_nome text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.layouts_internos TO authenticated;
GRANT ALL ON public.layouts_internos TO service_role;

ALTER TABLE public.layouts_internos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Aprovados leem layouts_internos" ON public.layouts_internos
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados criam layouts_internos" ON public.layouts_internos
  FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados atualizam layouts_internos" ON public.layouts_internos
  FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados removem layouts_internos" ON public.layouts_internos
  FOR DELETE TO authenticated USING (private.is_approved(auth.uid()));

CREATE TRIGGER layouts_internos_updated_at
  BEFORE UPDATE ON public.layouts_internos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();