revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.registrar_acesso() from public, anon;
grant execute on function public.registrar_acesso() to authenticated;
revoke all on function public.has_role(uuid, app_role) from public, anon;
grant execute on function public.has_role(uuid, app_role) to authenticated;
revoke all on function public.is_approved(uuid) from public, anon;
grant execute on function public.is_approved(uuid) to authenticated;