-- ============================================================
-- SINCRONIZAÇÃO SGI (somente leitura do SGI) + CACHE DE IMAGENS
-- Tabelas novas e isoladas: nada aqui altera dados próprios do ROCCO.
-- ============================================================

-- ---------- Alocações vindas do SGI ----------
CREATE TABLE public.sgi_alocacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL,
  codigo_completo text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  endereco text NOT NULL DEFAULT '',
  rua text,
  rack text,
  nivel text,
  posicao text,
  situacao text,
  quantidade numeric,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  sincronizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sku, endereco)
);
CREATE INDEX sgi_alocacoes_sku_idx ON public.sgi_alocacoes (sku);

GRANT SELECT ON public.sgi_alocacoes TO authenticated;
GRANT ALL ON public.sgi_alocacoes TO service_role;
ALTER TABLE public.sgi_alocacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Aprovados leem sgi_alocacoes" ON public.sgi_alocacoes
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));

-- ---------- Tokens de sincronização (somente hash) ----------
CREATE TABLE public.sgi_sync_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  prefixo text NOT NULL DEFAULT '',
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  revogado_em timestamptz,
  ultimo_uso_em timestamptz
);

GRANT SELECT ON public.sgi_sync_tokens TO authenticated;
GRANT ALL ON public.sgi_sync_tokens TO service_role;
ALTER TABLE public.sgi_sync_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin le tokens sgi" ON public.sgi_sync_tokens
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role));

-- ---------- Histórico de sincronizações ----------
CREATE TABLE public.sgi_sync_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origem text NOT NULL DEFAULT 'SGI',
  status text NOT NULL DEFAULT 'concluido',
  recebidos integer NOT NULL DEFAULT 0,
  importados integer NOT NULL DEFAULT 0,
  atualizados integer NOT NULL DEFAULT 0,
  ignorados integer NOT NULL DEFAULT 0,
  erros integer NOT NULL DEFAULT 0,
  duracao_ms integer NOT NULL DEFAULT 0,
  mensagem text NOT NULL DEFAULT '',
  versao text NOT NULL DEFAULT '',
  dispositivo text NOT NULL DEFAULT '',
  token_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sgi_sync_execucoes_created_idx ON public.sgi_sync_execucoes (created_at DESC);

GRANT SELECT ON public.sgi_sync_execucoes TO authenticated;
GRANT ALL ON public.sgi_sync_execucoes TO service_role;
ALTER TABLE public.sgi_sync_execucoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Aprovados leem sync sgi" ON public.sgi_sync_execucoes
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));

-- ---------- Cache de imagens de produtos ----------
CREATE TABLE public.produto_imagens (
  sku text PRIMARY KEY,
  marca text NOT NULL DEFAULT '',
  nome text NOT NULL DEFAULT '',
  url_pagina text NOT NULL DEFAULT '',
  url_imagem text NOT NULL DEFAULT '',
  fonte text NOT NULL DEFAULT '',
  origem text NOT NULL DEFAULT 'auto',
  status text NOT NULL DEFAULT 'pendente',
  tentativas integer NOT NULL DEFAULT 0,
  descoberto_em timestamptz,
  verificado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.produto_imagens TO authenticated;
GRANT ALL ON public.produto_imagens TO service_role;
ALTER TABLE public.produto_imagens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Aprovados leem imagens" ON public.produto_imagens
  FOR SELECT TO authenticated USING (private.is_approved(auth.uid()));
CREATE POLICY "Admin grava imagens" ON public.produto_imagens
  FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admin atualiza imagens" ON public.produto_imagens
  FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admin remove imagens" ON public.produto_imagens
  FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'admin'::app_role));