import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — VD AMS" },
      { name: "description", content: "Acesse o VD AMS para gerenciar estoque, endereçamento e movimentações." },
      { property: "og:title", content: "VD AMS" },
      { property: "og:description", content: "Sistema de gestão de estoque e endereçamento." },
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

  useEffect(() => { iniciar(); }, [iniciar]);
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
          email, password: senha,
          options: { emailRedirectTo: `${window.location.origin}/`, data: { nome } },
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
      toast.error(msg.includes("Invalid login") ? "E-mail ou senha inválidos." : msg.includes("already registered") ? "E-mail já cadastrado." : msg);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F8FF] px-4 py-10">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-blue-300/20 blur-3xl" />
        <div className="absolute -bottom-32 -right-20 size-96 rounded-full bg-sky-300/25 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-2 bg-gradient-to-r from-emerald-500 via-pink-500 via-60% to-rose-700" />
      </div>
      <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/80 bg-white/90 p-7 shadow-[0_24px_80px_rgba(12,48,105,0.14)] backdrop-blur-xl sm:p-9">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex flex-col items-center text-center">
            <span className="border-b-[3px] border-primary pb-1 text-[34px] font-black leading-none tracking-tight text-[#08275C]">VD AMS</span>
            <span className="mt-2 text-[14px] font-bold uppercase leading-none tracking-[0.32em] text-slate-500">ROCCO</span>
          </div>
          <p className="text-sm font-medium text-slate-500">Gestão inteligente de estoque e endereçamento</p>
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
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </div>
          {modo !== "recuperar" && (
            <div className="space-y-1.5">
              <Label htmlFor="senha">Senha</Label>
              <Input id="senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required minLength={6} autoComplete={modo === "login" ? "current-password" : "new-password"} />
            </div>
          )}
          <Button type="submit" className="w-full rounded-xl bg-gradient-to-r from-[#09285D] to-[#0879E7] font-semibold shadow-lg shadow-blue-900/15 hover:brightness-110" disabled={enviando}>
            {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
            {modo === "login" ? "Entrar" : modo === "cadastro" ? "Criar conta" : "Enviar recuperação"}
          </Button>
        </form>

        <div className="mt-5 space-y-2 text-center text-sm">
          {modo !== "login" ? (
            <button type="button" className="text-primary hover:underline" onClick={() => setModo("login")}>Já tenho conta — entrar</button>
          ) : (
            <>
              <button type="button" className="block w-full text-primary hover:underline" onClick={() => setModo("cadastro")}>Criar conta</button>
              <button type="button" className="block w-full text-muted-foreground hover:underline" onClick={() => setModo("recuperar")}>Esqueci minha senha</button>
            </>
          )}
        </div>
        <div className="mt-8 flex items-center justify-center gap-2">
          <span className="h-px w-10 bg-slate-200" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">VD AMS • Gestão de estoque</span>
          <span className="h-px w-10 bg-slate-200" />
        </div>
      </div>
    </main>
  );
}