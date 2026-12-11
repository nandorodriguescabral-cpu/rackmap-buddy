alter table public.profiles add column if not exists avatar_config jsonb not null default '{}'::jsonb;
drop policy if exists "Usuario atualiza o proprio perfil" on public.profiles;
create policy "Usuario atualiza o proprio perfil" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
