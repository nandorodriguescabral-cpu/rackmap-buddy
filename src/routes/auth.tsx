import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Boxes } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — RackMap Buddy" },
      {
        name: "description",
        content: "Acesse o RackMap Buddy para endereçar produtos, consultar o mapa de racks e sincronizar os dados.",
      },
      { property: "og:title", content: "Entrar — RackMap Buddy" },
      { property: "og:description", content: "Login e cadastro do sistema de endereçamento RackMap Buddy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

type Modo = "login" | "cadastro" | "recuperar";

function AuthPage() {
  const navigate = useNavigate();
  const { usuario, carregando, iniciar } = useAuth();
  const [modo, setModo] = useState<Modo>("login");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    iniciar();
  }, [iniciar]);

  useEffect(() => {
    if (!carregando && usuario) void navigate({ to: "/" });
  }, [carregando, usuario, navigate]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    try {
      if (modo === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
        await useAuth.getState().recarregarPerfil();
        void navigate({ to: "/" });
      } else if (modo === "cadastro") {
        const { error } = await supabase.auth.signUp({
          email,
          password: senha,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: { nome },
          },
        });
        if (error) throw error;
        toast.success("Cadastro enviado. Aguarde a aprovação de um administrador.");
        setModo("login");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`,
        });
        if (error) throw error;
        toast.success("Se o e-mail existir, enviaremos as instruções de recuperação.");
        setModo("login");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao processar";
      toast.error(
        msg.includes("Invalid login") ? "E-mail ou senha inválidos." : msg.includes("already registered") ? "E-mail já cadastrado." : msg,
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Boxes className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold leading-none">RackMap Buddy</h1>
            <p className="mt-1 text-xs text-muted-foreground">Endereçamento físico de produtos</p>
          </div>
        </div>

        <form onSubmit={enviar} className="space-y-4">
          {modo === "cadastro" && (
            <div className="space-y-1.5">
              <Label htmlFor="nome">Nome completo</Label>
              <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          {modo !== "recuperar" && (
            <div className="space-y-1.5">
              <Label htmlFor="senha">Senha</Label>
              <Input
                id="senha"
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                minLength={6}
                autoComplete={modo === "login" ? "current-password" : "new-password"}
              />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={enviando}>
            {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
            {modo === "login" ? "Entrar" : modo === "cadastro" ? "Criar conta" : "Enviar recuperação"}
          </Button>
        </form>

        <div className="mt-5 space-y-2 text-center text-sm">
          {modo !== "login" ? (
            <button type="button" className="text-primary hover:underline" onClick={() => setModo("login")}>
              Já tenho conta — entrar
            </button>
          ) : (
            <>
              <button type="button" className="block w-full text-primary hover:underline" onClick={() => setModo("cadastro")}>
                Criar conta
              </button>
              <button
                type="button"
                className="block w-full text-muted-foreground hover:underline"
                onClick={() => setModo("recuperar")}
              >
                Esqueci minha senha
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
