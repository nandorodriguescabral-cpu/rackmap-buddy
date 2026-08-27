CREATE TABLE public.fontes (
  id text PRIMARY KEY,
  ativa boolean NOT NULL DEFAULT false,
  nome_arquivo text NOT NULL DEFAULT '',
  storage_path text NOT NULL DEFAULT '',
  sheet_name text NOT NULL DEFAULT '',
  codigo_col text NOT NULL DEFAULT '',
  header_row integer NOT NULL DEFAULT 1,
  resumo jsonb NOT NULL DEFAULT '{}'::jsonb,
  importado_por uuid,
  importado_em timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.fontes TO authenticated;
GRANT ALL ON public.fontes TO service_role;

ALTER TABLE public.fontes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Aprovados leem fontes" ON public.fontes
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados gravam fontes" ON public.fontes
  FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados atualizam fontes" ON public.fontes
  FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));

CREATE TRIGGER update_fontes_updated_at BEFORE UPDATE ON public.fontes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.fontes (id) VALUES ('base_geral'), ('enderecamento'), ('porta_palete');