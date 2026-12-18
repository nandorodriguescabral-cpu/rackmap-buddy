create table if not exists public.caixas_fechadas_perfil_embalagem (
  sku text primary key,
  altura text not null check (altura in ('alta', 'baixa')),
  peso text not null check (peso in ('pesada', 'leve')),
  updated_at timestamptz not null default now()
);

alter table public.caixas_fechadas_perfil_embalagem enable row level security;

grant select, insert, update on public.caixas_fechadas_perfil_embalagem to authenticated;

drop policy if exists "Usuários autenticados podem consultar perfis de embalagem" on public.caixas_fechadas_perfil_embalagem;
create policy "Usuários autenticados podem consultar perfis de embalagem"
on public.caixas_fechadas_perfil_embalagem for select
to authenticated
using (true);

drop policy if exists "Usuários autenticados podem cadastrar perfis de embalagem" on public.caixas_fechadas_perfil_embalagem;
create policy "Usuários autenticados podem cadastrar perfis de embalagem"
on public.caixas_fechadas_perfil_embalagem for insert
to authenticated
with check (true);

drop policy if exists "Usuários autenticados podem atualizar perfis de embalagem" on public.caixas_fechadas_perfil_embalagem;
create policy "Usuários autenticados podem atualizar perfis de embalagem"
on public.caixas_fechadas_perfil_embalagem for update
to authenticated
using (true)
with check (true);
