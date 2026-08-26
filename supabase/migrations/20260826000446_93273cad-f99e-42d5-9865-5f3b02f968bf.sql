create type public.app_role as enum ('admin', 'user');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  status text not null default 'pendente' check (status in ('pendente','ativo','rejeitado','desativado')),
  ultimo_acesso timestamptz,
  aprovado_por uuid,
  aprovado_em timestamptz,
  created_at timestamptz not null default now()
);

grant select on public.profiles to authenticated;
grant update on public.profiles to authenticated;
grant all on public.profiles to service_role;

alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);

grant select on public.user_roles to authenticated;
grant insert, update, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  )
$$;

create or replace function public.is_approved(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = _user_id and status = 'ativo'
  )
$$;

create or replace function public.registrar_acesso()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set ultimo_acesso = now() where id = auth.uid();
$$;

grant execute on function public.registrar_acesso() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_primeiro boolean;
begin
  v_primeiro := not exists (select 1 from public.user_roles where role = 'admin');

  insert into public.profiles (id, nome, email, status, aprovado_em)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce(new.email, ''),
    case when v_primeiro then 'ativo' else 'pendente' end,
    case when v_primeiro then now() else null end
  );

  if v_primeiro then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  else
    insert into public.user_roles (user_id, role) values (new.id, 'user');
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create policy "Usuario ve o proprio perfil"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

create policy "Admin ve todos os perfis"
  on public.profiles for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create policy "Admin gerencia perfis"
  on public.profiles for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create policy "Usuario ve o proprio papel"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id);

create policy "Admin ve todos os papeis"
  on public.user_roles for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create policy "Admin gerencia papeis"
  on public.user_roles for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin'));

create policy "Admin atualiza papeis"
  on public.user_roles for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create policy "Admin remove papeis"
  on public.user_roles for delete to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create table public.produtos (
  sku text primary key,
  descricao text not null default '',
  estoque numeric,
  dados_extra jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.produtos to authenticated;
grant all on public.produtos to service_role;

alter table public.produtos enable row level security;

create policy "Aprovados leem produtos"
  on public.produtos for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados gravam produtos"
  on public.produtos for insert to authenticated
  with check (public.is_approved(auth.uid()));

create policy "Aprovados atualizam produtos"
  on public.produtos for update to authenticated
  using (public.is_approved(auth.uid()))
  with check (public.is_approved(auth.uid()));

create policy "Aprovados removem produtos"
  on public.produtos for delete to authenticated
  using (public.is_approved(auth.uid()));

create table public.posicoes (
  id text primary key,
  estacao text not null,
  rack int not null,
  linha text not null,
  coluna text not null,
  sheet_row int,
  sku text,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.posicoes to authenticated;
grant all on public.posicoes to service_role;

alter table public.posicoes enable row level security;

create policy "Aprovados leem posicoes"
  on public.posicoes for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados gravam posicoes"
  on public.posicoes for insert to authenticated
  with check (public.is_approved(auth.uid()));

create policy "Aprovados atualizam posicoes"
  on public.posicoes for update to authenticated
  using (public.is_approved(auth.uid()))
  with check (public.is_approved(auth.uid()));

create policy "Aprovados removem posicoes"
  on public.posicoes for delete to authenticated
  using (public.is_approved(auth.uid()));

create index posicoes_sku_idx on public.posicoes (sku) where sku is not null;
create index posicoes_estacao_rack_idx on public.posicoes (estacao, rack);

create table public.pp_posicoes (
  id text primary key,
  label text not null default '',
  sheet_row int,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.pp_posicoes to authenticated;
grant all on public.pp_posicoes to service_role;

alter table public.pp_posicoes enable row level security;

create policy "Aprovados leem pp_posicoes"
  on public.pp_posicoes for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados gravam pp_posicoes"
  on public.pp_posicoes for insert to authenticated
  with check (public.is_approved(auth.uid()));

create policy "Aprovados atualizam pp_posicoes"
  on public.pp_posicoes for update to authenticated
  using (public.is_approved(auth.uid()))
  with check (public.is_approved(auth.uid()));

create policy "Aprovados removem pp_posicoes"
  on public.pp_posicoes for delete to authenticated
  using (public.is_approved(auth.uid()));

create table public.pp_itens (
  id uuid primary key default gen_random_uuid(),
  posicao_id text not null references public.pp_posicoes(id) on delete cascade,
  slot smallint not null check (slot between 1 and 6),
  sku text not null,
  caixas int not null default 0 check (caixas >= 0),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (posicao_id, slot)
);

grant select, insert, update, delete on public.pp_itens to authenticated;
grant all on public.pp_itens to service_role;

alter table public.pp_itens enable row level security;

create policy "Aprovados leem pp_itens"
  on public.pp_itens for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados gravam pp_itens"
  on public.pp_itens for insert to authenticated
  with check (public.is_approved(auth.uid()));

create policy "Aprovados atualizam pp_itens"
  on public.pp_itens for update to authenticated
  using (public.is_approved(auth.uid()))
  with check (public.is_approved(auth.uid()));

create policy "Aprovados removem pp_itens"
  on public.pp_itens for delete to authenticated
  using (public.is_approved(auth.uid()));

create index pp_itens_sku_idx on public.pp_itens (sku);

create table public.historico (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  usuario_nome text not null default '',
  tipo text not null,
  acao text not null,
  sku text,
  de_valor text,
  para_valor text,
  detalhes jsonb not null default '{}'::jsonb,
  reverte_id uuid,
  created_at timestamptz not null default now()
);

grant select, insert on public.historico to authenticated;
grant all on public.historico to service_role;

alter table public.historico enable row level security;

create policy "Aprovados leem historico"
  on public.historico for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados registram historico"
  on public.historico for insert to authenticated
  with check (public.is_approved(auth.uid()) and auth.uid() = user_id);

create index historico_created_idx on public.historico (created_at desc);
create index historico_sku_idx on public.historico (sku) where sku is not null;
create index historico_user_idx on public.historico (user_id);

create table public.importacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  usuario_nome text not null default '',
  tipo_base text not null,
  nome_arquivo text not null,
  total_registros int not null default 0,
  validos int not null default 0,
  alteracoes int not null default 0,
  novos int not null default 0,
  removidos int not null default 0,
  erros int not null default 0,
  status text not null default 'confirmada',
  created_at timestamptz not null default now()
);

grant select, insert on public.importacoes to authenticated;
grant all on public.importacoes to service_role;

alter table public.importacoes enable row level security;

create policy "Aprovados leem importacoes"
  on public.importacoes for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados registram importacoes"
  on public.importacoes for insert to authenticated
  with check (public.is_approved(auth.uid()) and auth.uid() = user_id);

create table public.versoes (
  id uuid primary key default gen_random_uuid(),
  numero int not null,
  user_id uuid,
  usuario_nome text not null default '',
  descricao text not null default '',
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

grant select, insert on public.versoes to authenticated;
grant all on public.versoes to service_role;

alter table public.versoes enable row level security;

create policy "Aprovados leem versoes"
  on public.versoes for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados criam versoes"
  on public.versoes for insert to authenticated
  with check (public.is_approved(auth.uid()));

create table public.bases (
  id text primary key,
  nome_arquivo text not null,
  storage_path text not null,
  sheet_name text not null default '',
  codigo_col text not null default '',
  header_row int not null default 1,
  importado_por uuid,
  importado_em timestamptz not null default now()
);

grant select, insert, update on public.bases to authenticated;
grant all on public.bases to service_role;

alter table public.bases enable row level security;

create policy "Aprovados leem bases"
  on public.bases for select to authenticated
  using (public.is_approved(auth.uid()));

create policy "Aprovados gravam bases"
  on public.bases for insert to authenticated
  with check (public.is_approved(auth.uid()));

create policy "Aprovados atualizam bases"
  on public.bases for update to authenticated
  using (public.is_approved(auth.uid()))
  with check (public.is_approved(auth.uid()));

alter publication supabase_realtime add table public.posicoes;
alter publication supabase_realtime add table public.pp_itens;
alter publication supabase_realtime add table public.pp_posicoes;
alter publication supabase_realtime add table public.produtos;