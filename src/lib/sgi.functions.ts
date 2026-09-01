/**
 * Administração do token de sincronização SGI.
 *
 * O token serve EXCLUSIVAMENTE para a rota /api/public/sgi-sync. Ele não dá
 * acesso administrativo, não lê o banco e não apaga nada. Só o hash é
 * guardado: o valor completo é mostrado uma única vez, na criação.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function exigirAdmin(ctx: { supabase: { rpc: Function }; userId: string }) {
  const { data } = await (ctx.supabase.rpc as (n: string, a: unknown) => Promise<{ data: boolean }>)(
    "has_role",
    { _user_id: ctx.userId, _role: "admin" },
  );
  if (!data) throw new Error("Somente administradores podem gerenciar o token de sincronização.");
}

function novoToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return (
    "rocco_sgi_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

export async function hashToken(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Gera um token novo e revoga os anteriores (rotação). */
export const gerarTokenSgi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ token: string; prefixo: string }> => {
    await exigirAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const token = novoToken();
    const hash = await hashToken(token);
    const prefixo = token.slice(0, 14);
    await supabaseAdmin
      .from("sgi_sync_tokens")
      .update({ ativo: false, revogado_em: new Date().toISOString() })
      .eq("ativo", true);
    const { error } = await supabaseAdmin.from("sgi_sync_tokens").insert({
      token_hash: hash,
      prefixo,
      criado_por: context.userId,
    });
    if (error) throw new Error(error.message);
    return { token, prefixo };
  });

/** Revoga todos os tokens ativos. A sincronização passa a ser recusada. */
export const revogarTokensSgi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ revogados: number }> => {
    await exigirAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("sgi_sync_tokens")
      .update({ ativo: false, revogado_em: new Date().toISOString() })
      .eq("ativo", true)
      .select("id");
    if (error) throw new Error(error.message);
    return { revogados: data?.length ?? 0 };
  });
