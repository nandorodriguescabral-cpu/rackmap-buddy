alter table public.profiles add column if not exists avatar_config jsonb not null default '{}'::jsonb;
drop policy if exists "Usuario atualiza o proprio perfil" on public.profiles;
create policy "Usuario atualiza o proprio perfil" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

alter table public.profiles add column if not exists colaborador_nome text;
create unique index if not exists profiles_colaborador_nome_uidx
  on public.profiles (colaborador_nome) where colaborador_nome is not null;
create or replace function public.listar_avatares_colaboradores()
returns table (nome text, avatar_config jsonb)
language sql stable security definer set search_path = public
as $$
  select p.colaborador_nome, p.avatar_config
  from public.profiles p
  where p.status = 'ativo'
    and p.colaborador_nome is not null
    and private.is_approved(auth.uid());
$$;
grant execute on function public.listar_avatares_colaboradores() to authenticated;
