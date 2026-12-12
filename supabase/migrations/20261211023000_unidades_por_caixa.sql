alter table public.produtos
  add column if not exists unidades_por_caixa integer;

alter table public.produtos
  drop constraint if exists produtos_unidades_por_caixa_check;

alter table public.produtos
  add constraint produtos_unidades_por_caixa_check
  check (unidades_por_caixa is null or unidades_por_caixa > 0);
