-- 1) Remove anonymous access to the "planilhas" storage bucket
DROP POLICY IF EXISTS "TEMP_SEM_LOGIN_planilhas_insert" ON storage.objects;
DROP POLICY IF EXISTS "TEMP_SEM_LOGIN_planilhas_select" ON storage.objects;
DROP POLICY IF EXISTS "TEMP_SEM_LOGIN_planilhas_update" ON storage.objects;

-- 2) Move SECURITY DEFINER helpers out of the API-exposed public schema
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

ALTER FUNCTION public.has_role(uuid, public.app_role) SET SCHEMA private;
ALTER FUNCTION public.is_approved(uuid) SET SCHEMA private;
ALTER FUNCTION public.handle_new_user() SET SCHEMA private;

ALTER FUNCTION private.has_role(uuid, public.app_role) SET search_path = public, private;
ALTER FUNCTION private.is_approved(uuid) SET search_path = public, private;
ALTER FUNCTION private.handle_new_user() SET search_path = public, private;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_approved(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_approved(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.handle_new_user() TO service_role;

-- 3) registrar_acesso no longer needs elevated rights
CREATE OR REPLACE FUNCTION public.registrar_acesso()
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  update public.profiles set ultimo_acesso = now() where id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.registrar_acesso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_acesso() TO authenticated, service_role;

-- Allow a user to touch only their own row, and block self-promotion
CREATE POLICY "Usuario atualiza proprio acesso"
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION private.profiles_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, private
AS $$
begin
  if private.has_role(auth.uid(), 'admin') then
    return new;
  end if;
  new.id := old.id;
  new.nome := old.nome;
  new.email := old.email;
  new.status := old.status;
  new.aprovado_por := old.aprovado_por;
  new.aprovado_em := old.aprovado_em;
  new.created_at := old.created_at;
  return new;
end;
$$;

DROP TRIGGER IF EXISTS profiles_guard_update ON public.profiles;
CREATE TRIGGER profiles_guard_update
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.profiles_guard();