import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type Perfil } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/auditoria";
import { COLABORADORES } from "@/lib/colaboradores";

export const Route = createFileRoute("/usuarios")({
  head: () => ({
    meta: [
      { title: "Usuários — VD ROCCO" },
      {
        name: "description",
        content: "Área administrativa: aprove, ative ou desative os usuários do sistema de endereçamento.",
      },
      { property: "og:title", content: "Usuários — VD ROCCO" },
      { property: "og:description", content: "Gestão de acessos e aprovações do VD ROCCO." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Usuarios,
});

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

type Linha = Perfil & { papel: string };

function Usuarios() {
  const admin = useAuth((s) => s.admin);
  const carregandoAuth = useAuth((s) => s.carregando);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);

  const buscar = useCallback(async () => {
    setCarregando(true);
    const [{ data: perfis, error }, { data: papeis }] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (error) toast.error(error.message);
    const mapaPapel = new Map((papeis ?? []).map((p) => [p.user_id, p.role]));
    setLinhas(((perfis ?? []) as Perfil[]).map((p) => ({ ...p, papel: mapaPapel.get(p.id) ?? "user" })));
    setCarregando(false);
  }, []);

  useEffect(() => {
    if (admin) void buscar();
  }, [admin, buscar]);

  const associarColaborador = async (p: Linha, nome: string) => {
    const { error } = await supabase.from("profiles").update({ colaborador_nome: nome || null }).eq("id", p.id);
    if (error) return void toast.error(error.message);
    toast.success(nome ? `${nome} associado à conta.` : "Associação removida.");
    void buscar();
  };

  const mudarStatus = async (p: Linha, status: "ativo" | "pendente" | "inativo") => {
    const { error } = await supabase
      .from("profiles")
      .update({
        status,
        ...(status === "ativo" ? { aprovado_em: new Date().toISOString() } : {}),
      })
      .eq("id", p.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    registrarAuditoria({
      tipo: "administracao",
      acao: status === "ativo" ? "Aprovação de usuário" : status === "inativo" ? "Desativação de usuário" : "Usuário voltou a pendente",
      de: p.status,
      para: status,
      detalhes: { alvo: p.email },
    });
    toast.success("Usuário atualizado.");
    void buscar();
  };

  if (carregandoAuth)
    return (
      <AppShell title="Usuários">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </AppShell>
    );

  if (!admin)
    return (
      <AppShell title="Usuários">
        <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          Área restrita a administradores.
        </div>
      </AppShell>
    );

  return (
    <AppShell title="Usuários">
      {carregando ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full table-fixed text-sm md:table-auto">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="w-[54%] px-3 py-3 text-left font-medium sm:px-4 md:w-auto">Usuário</th>
                <th className="hidden px-4 py-3 text-left font-medium sm:table-cell">Colaborador</th>
                <th className="w-[34%] px-2 py-3 text-left font-medium sm:px-4 md:w-auto">Status</th>
                <th className="hidden px-4 py-3 text-left font-medium md:table-cell">Último acesso</th>
                <th className="hidden px-4 py-3 text-right font-medium md:table-cell">Ações</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="px-4 py-3">
                    <p className="flex items-center gap-1.5 font-medium">
                      {p.nome || "—"}
                      {p.papel === "admin" && <ShieldCheck className="size-3.5 text-primary" />}
                    </p>
                    <p className="text-xs text-muted-foreground">{p.email}</p>
                  </td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <select aria-label={`Colaborador associado a ${p.nome || p.email}`} className="w-full max-w-44 rounded-md border border-input bg-background px-2 py-2 text-xs" value={p.colaborador_nome ?? ""} onChange={e => void associarColaborador(p, e.target.value)}>
                      <option value="">Não associado</option>
                      {COLABORADORES.map(nome => <option key={nome} value={nome}>{nome}</option>)}
                    </select>
                  </td>
                  <td className="w-[34%] px-2 py-3 sm:px-4 md:w-auto">
                    <div className="flex flex-col items-start gap-2">
                      <span
                        className={
                          p.status === "ativo"
                            ? "rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600"
                            : p.status === "pendente"
                              ? "rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-600"
                              : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
                        }
                      >
                        {p.status}
                      </span>
                      {p.status !== "ativo" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 px-2 text-xs md:hidden"
                          onClick={() => void mudarStatus(p, "ativo")}
                        >
                          <UserCheck className="mr-1 size-3.5" /> Aprovar
                        </Button>
                      )}
                      {p.status === "ativo" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs md:hidden"
                          onClick={() => void mudarStatus(p, "inativo")}
                        >
                          <UserX className="mr-1 size-3.5" /> Desativar
                        </Button>
                      )}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">{fmt(p.ultimo_acesso)}</td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <div className="flex justify-end gap-2">
                      {p.status !== "ativo" && (
                        <Button size="sm" variant="outline" onClick={() => void mudarStatus(p, "ativo")}>
                          <UserCheck className="mr-1 size-3.5" /> Aprovar
                        </Button>
                      )}
                      {p.status === "ativo" && (
                        <Button size="sm" variant="ghost" onClick={() => void mudarStatus(p, "inativo")}>
                          <UserX className="mr-1 size-3.5" /> Desativar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!linhas.length && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
