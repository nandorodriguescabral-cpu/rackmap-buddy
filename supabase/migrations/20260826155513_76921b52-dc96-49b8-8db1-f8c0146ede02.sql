-- ETAPA 1: acesso temporário sem login.
-- Todas as policies abaixo têm o prefixo TEMP_SEM_LOGIN_ e DEVEM ser removidas
-- na Etapa 2, quando a autenticação com aprovação entrar em vigor.

grant select, insert, update, delete on public.posicoes to anon;
grant select, insert, update, delete on public.produtos to anon;
grant select, insert, update, delete on public.pp_posicoes to anon;
grant select, insert, update, delete on public.pp_itens to anon;
grant select, insert, update on public.bases to anon;
grant select, insert on public.versoes to anon;
grant select, insert on public.importacoes to anon;

create policy "TEMP_SEM_LOGIN_posicoes" on public.posicoes for all to anon using (true) with check (true);
create policy "TEMP_SEM_LOGIN_produtos" on public.produtos for all to anon using (true) with check (true);
create policy "TEMP_SEM_LOGIN_pp_posicoes" on public.pp_posicoes for all to anon using (true) with check (true);
create policy "TEMP_SEM_LOGIN_pp_itens" on public.pp_itens for all to anon using (true) with check (true);

create policy "TEMP_SEM_LOGIN_bases_select" on public.bases for select to anon using (true);
create policy "TEMP_SEM_LOGIN_bases_insert" on public.bases for insert to anon with check (true);
create policy "TEMP_SEM_LOGIN_bases_update" on public.bases for update to anon using (true) with check (true);

create policy "TEMP_SEM_LOGIN_versoes_select" on public.versoes for select to anon using (true);
create policy "TEMP_SEM_LOGIN_versoes_insert" on public.versoes for insert to anon with check (true);

create policy "TEMP_SEM_LOGIN_importacoes_select" on public.importacoes for select to anon using (true);
create policy "TEMP_SEM_LOGIN_importacoes_insert" on public.importacoes for insert to anon with check (true);

-- Armazenamento da planilha original (bucket privado "planilhas")
create policy "TEMP_SEM_LOGIN_planilhas_select" on storage.objects for select to anon
  using (bucket_id = 'planilhas');
create policy "TEMP_SEM_LOGIN_planilhas_insert" on storage.objects for insert to anon
  with check (bucket_id = 'planilhas');
create policy "TEMP_SEM_LOGIN_planilhas_update" on storage.objects for update to anon
  using (bucket_id = 'planilhas') with check (bucket_id = 'planilhas');

create policy "Aprovados leem planilhas" on storage.objects for select to authenticated
  using (bucket_id = 'planilhas' and public.is_approved(auth.uid()));
create policy "Aprovados gravam planilhas" on storage.objects for insert to authenticated
  with check (bucket_id = 'planilhas' and public.is_approved(auth.uid()));
create policy "Aprovados atualizam planilhas" on storage.objects for update to authenticated
  using (bucket_id = 'planilhas' and public.is_approved(auth.uid()))
  with check (bucket_id = 'planilhas' and public.is_approved(auth.uid()));