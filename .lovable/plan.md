# Evolução do ROCCO — Sincronização SGI + Pesquisa Inteligente + Imagens

## 1. Análise da arquitetura atual

**App**: TanStack Start (React 19 + Vite), PWA mobile-first, rotas em `src/routes/*`. Não existe ainda `src/routes/api/` — nenhum endpoint HTTP público foi criado até agora.

**Banco (Lovable Cloud)**: `produtos` (Base Geral, ~32k SKUs), `posicoes` (Linha de Separação), `pp_posicoes` + `pp_itens` (Porta-Palete), `layouts_internos` (subendereçamento), `marcas` + `sku_marcas` (selos), `fontes` (controle das 3 planilhas ativas), `bases`, `importacoes`, `historico` (auditoria append-only), `versoes`, `profiles` + `user_roles` (admin/user), storage privado `planilhas`.

**Autenticação**: Supabase Auth com aprovação (`profiles.status`), RLS via `private.is_approved()` e `private.has_role()`. Sem `_authenticated/`: as rotas usam o store/`auth.ts`.

**Dados/estado**: `src/lib/store.ts` (Zustand) carrega banco → IndexedDB como cache; `src/lib/sync.ts` mantém fila offline; `src/lib/fontes.ts` decide o que é fonte ativa.

**Pesquisa hoje**: `src/lib/busca.ts` (normalização, abreviações, sinônimos, Levenshtein, ranking) consumido por `src/routes/pesquisa.tsx`, que indexa produtos + endereços da Separação, Porta-Palete e layouts internos. Filtros: todos / endereçados / em estoque sem endereço / com estoque / sem estoque / duplicados + filtro por marca.

**SKU**: `src/lib/sku.ts` — `normalizarSku` (sempre texto, 5 dígitos) e `extrairSku` (5 dígitos anteriores ao último). Regra preservada integralmente.

**Onde os novos recursos entram**: sincronização SGI = novas tabelas + rota `src/routes/api/public/sgi-sync.ts` + novo card na aba Importação; imagens = nova tabela de cache + server functions + miniatura no card da pesquisa. Nada de Edge Functions Supabase (o stack usa server functions/rotas TanStack).

## 2. Plano por etapas

### Etapa 1 — Estrutura de dados da sincronização SGI
Migração criando (com GRANTs e RLS):
- `sgi_alocacoes`: `sku`, `codigo_completo`, `descricao`, `endereco`, `rua`, `rack`, `nivel`, `posicao`, `situacao`, `quantidade`, `payload` (jsonb com os campos realmente encontrados), `sincronizado_em`. Chave por `sku`+`endereco`. **Somente dados de origem SGI** — nenhuma escrita em `posicoes`, `produtos` ou `pp_*`.
- `sgi_sync_tokens`: hash do token (nunca o valor), prefixo visível, `ativo`, `created_at`, `created_by`, `ultimo_uso_em`. Leitura só para admin; o endpoint valida via service role.
- `sgi_sync_execucoes`: histórico (recebidos, importados, atualizados, ignorados, erros, duração, status, mensagem, origem `SGI`, versão da rotina, user-agent).

### Etapa 2 — Endpoint e segurança
`POST /api/public/sgi-sync` (rota TanStack, sem sessão de usuário):
- exige `Authorization: Bearer <token>`, compara hash em tempo constante, rejeita token inativo;
- valida payload com Zod (`strict`, limite de linhas e de tamanho do corpo, tipos coeridos);
- aplica `extrairSku`/`normalizarSku`; linha sem SKU válido de 5 dígitos vira "ignorado", nunca erro fatal;
- UPSERT em lote em `sgi_alocacoes` apenas; falha parcial não apaga nada;
- rate limit por token (janela curta + mínimo entre sincronizações);
- grava `sgi_sync_execucoes` e atualiza `ultimo_uso_em`; responde o JSON de contagens.

### Etapa 3 — Bookmarklet
Gerador na aba Importação (admin): produz o `javascript:` já com o token e a URL do ROCCO.
Script: confere domínio `sgi.e-boticario.com.br` e o caminho da tela; localiza a tabela de resultados e mapeia colunas pelos cabeçalhos; se domínio/URL/tabela não conferirem, exibe a mensagem prevista e **não envia nada**. Só lê DOM — sem cookies, sem login, sem navegação, sem escrita no SGI. Mostra o resumo retornado pelo ROCCO.

### Etapa 4 — Histórico e interface
- Aba Importação ganha a terceira seção "Sincronização SGI": status (🟢/🔴), última sincronização, registros, último resultado, token (gerar/revogar/rotacionar, valor exibido uma única vez), botão de copiar bookmarklet e instruções passo a passo para Chrome Android.
- Tela/seção "Histórico de sincronizações" listando as execuções. Falha nunca apaga dados anteriores.

### Etapa 5 — Pesquisa inteligente
Evolução de `src/lib/busca.ts` (sem trocar o motor por outro):
- ranking explícito na ordem pedida (SKU exato > código exato > descrição exata > todas as palavras > parcial > abreviação > typo > sinônimo);
- dicionário de abreviações extraído para módulo próprio, ampliável, com abreviação por prefixo automática já existente;
- campos indexados passam a incluir marca e os dados do SGI (rua/rack/nível/posição/situação);
- debounce no campo, índice memoizado e resultados paginados para manter a fluidez no celular.
Filtros atuais continuam funcionando combinados com a busca.

### Etapa 6 — Sistema de imagens
- Tabela `produto_imagens`: `sku`, `marca`, `nome`, `url_pagina`, `url_imagem`, `fonte`, `origem` (`auto`/`manual`), `status` (`encontrada`/`nao_encontrada`/`pendente`), `descoberto_em`, `verificado_em`. Manual tem prioridade sobre automático.
- Server function de descoberta: identifica a marca via `sku_marcas`/`marcas`, consulta a busca pública do site da marca correspondente (`?q=<sku>`), valida SKU + marca + nome antes de aceitar, extrai a imagem principal (og:image/JSON-LD). Sem login, sem CAPTCHA, sem scraping amplo; falha vira `nao_encontrada` com nova tentativa possível.
- Execução em segundo plano e sob demanda (nunca a cada tecla). Pesquisa lê só o cache.
- UI: miniatura otimizada no card de resultado, imagem maior no detalhe do produto, placeholder no fallback. Painel admin para adicionar/substituir/remover imagem, ver fonte/URL e forçar nova busca — com auditoria.

### Etapa 7 — Testes e validação
Cobrir a matriz pedida: token inválido/revogado, payload inválido, página errada, tabela ausente, SKU inválido, duplicados, sync repetida e interrompida; pesquisa por SKU exato/parcial, descrição, abreviação, typo, palavras fora de ordem, acentos e filtros combinados; imagens encontrada/não encontrada/manual/cache/fonte fora do ar; verificação em viewport mobile.

## 3. Garantias
Nenhuma funcionalidade existente é removida ou reescrita. A sincronização grava só em tabelas novas de origem SGI (UPSERT, nunca replace). IndexedDB, banco central, auth, mapa, bipagem, exportação XLSX e auditoria permanecem como estão. Nenhuma credencial do SGI é armazenada, nenhum CAPTCHA é tocado, nenhuma escrita é feita no SGI.

## 4. Ponto de decisão
As colunas exatas da tela do SGI só serão conhecidas na primeira execução real. O bookmarklet mapeia pelos cabeçalhos e, quando não reconhecer, mostra os cabeçalhos encontrados para ajuste — sem enviar dados.
