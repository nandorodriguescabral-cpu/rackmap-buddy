CREATE TABLE public.marcas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  selo text NOT NULL,
  palavras text[] NOT NULL DEFAULT '{}',
  prioridade integer NOT NULL DEFAULT 100,
  ativa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.marcas TO authenticated;
GRANT ALL ON public.marcas TO service_role;
ALTER TABLE public.marcas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Aprovados leem marcas" ON public.marcas FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Admin cria marcas" ON public.marcas FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admin atualiza marcas" ON public.marcas FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admin remove marcas" ON public.marcas FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE public.sku_marcas (
  sku text PRIMARY KEY,
  marca_id uuid REFERENCES public.marcas(id) ON DELETE SET NULL,
  marca_nome text NOT NULL DEFAULT '',
  selo text NOT NULL DEFAULT '?',
  confianca text NOT NULL DEFAULT 'baixa',
  metodo text NOT NULL DEFAULT 'regra',
  descricao_analisada text NOT NULL DEFAULT '',
  revisado boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sku_marcas TO authenticated;
GRANT ALL ON public.sku_marcas TO service_role;
ALTER TABLE public.sku_marcas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Aprovados leem sku_marcas" ON public.sku_marcas FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados gravam sku_marcas" ON public.sku_marcas FOR INSERT TO authenticated WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Aprovados atualizam sku_marcas" ON public.sku_marcas FOR UPDATE TO authenticated USING (private.is_approved(auth.uid())) WITH CHECK (private.is_approved(auth.uid()));
CREATE POLICY "Admin remove sku_marcas" ON public.sku_marcas FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql SET search_path = public;
CREATE TRIGGER update_marcas_updated_at BEFORE UPDATE ON public.marcas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_sku_marcas_updated_at BEFORE UPDATE ON public.sku_marcas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.marcas (nome, selo, palavras, prioridade) VALUES
  ('O Boticário', 'B', ARRAY['o boticario','boticario','botica','oboticario'], 10),
  ('Eudora', 'E', ARRAY['eudora'], 20),
  ('Quem Disse, Berenice?', 'Q', ARRAY['quem disse berenice','berenice','qdb'], 30),
  ('Make B.', 'M', ARRAY['make b','makeb','make b.'], 5),
  ('O.U.i', 'O', ARRAY['o.u.i','oui','o u i'], 40),
  ('Niina Secrets', 'N', ARRAY['niina secrets','niina'], 15);