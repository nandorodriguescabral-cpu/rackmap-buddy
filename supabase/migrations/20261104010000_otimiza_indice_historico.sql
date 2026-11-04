-- A tela de histórico ordena por data e usa o ID como desempate
-- para fazer paginação por cursor sem reler os registros anteriores.
create index if not exists historico_created_id_idx
  on public.historico (created_at desc, id desc);

-- O índice composto também atende consultas que ordenam somente por created_at.
drop index if exists public.historico_created_idx;
