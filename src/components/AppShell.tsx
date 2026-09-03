import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Map,
  Search,
  History,
  LayoutDashboard,
  Upload,
  Users,
  Boxes,
  Menu,
  LogOut,
  Loader2,
  Clock,
  Download,
  Settings,
  HelpCircle,
  Layers,
  Grid3X3,
  Tags,
  PackageCheck,
  Images,

} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";

const nav = [
  { to: "/", label: "Painel", icon: LayoutDashboard, cor: "text-primary", admin: false },
  { to: "/mapa", label: "Mapa", icon: Map, cor: "text-success", admin: false },
  { to: "/pesquisa", label: "Pesquisa", icon: Search, cor: "text-warning", admin: false },
  { to: "/porta-palete", label: "Porta-Palete", icon: Layers, cor: "text-primary", admin: false },
  { to: "/layout-interno", label: "Layout Interno", icon: Grid3X3, cor: "text-success", admin: false },
  { to: "/caixas-fechadas", label: "Caixas Fechadas", icon: PackageCheck, cor: "text-warning", admin: false },
  { to: "/importacoes", label: "Importações", icon: Upload, cor: "text-warning", admin: false },
  { to: "/historico", label: "Histórico", icon: History, cor: "text-success", admin: false },
  { to: "/exportacoes", label: "Exportações", icon: Download, cor: "text-primary", admin: false },
  { to: "/imagens", label: "Imagens", icon: Images, cor: "text-warning", admin: false },
  { to: "/marcas", label: "Marcas / Linhas", icon: Tags, cor: "text-primary", admin: false },
  { to: "/ajuda", label: "Ajuda", icon: HelpCircle, cor: "text-success", admin: false },
  { to: "/usuarios", label: "Usuários", icon: Users, cor: "text-warning", admin: true },
  { to: "/configuracoes", label: "Configurações", icon: Settings, cor: "text-muted-foreground", admin: false },
] as const;



function Navegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const admin = useAuth((s) => s.admin);
  return (
    <nav className="flex flex-col gap-1">
      {nav
        .filter((n) => !n.admin || admin)
        .map((n) => {
          const ativo = n.to === "/" ? path === "/" : path.startsWith(n.to);
          const Icon = n.icon;
          return (
            <Link
              key={n.to}
              to={n.to}
              onClick={aoNavegar}
              className={cn(
                "flex items-center gap-4 rounded-xl px-4 py-3.5 text-[15px] font-semibold transition-colors",
                ativo
                  ? "bg-primary/10 text-primary"
                  : "text-foreground/80 hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className={cn("size-6 shrink-0", ativo ? "text-primary" : n.cor)} />
              {n.label}
            </Link>
          );
        })}
    </nav>
  );
}

function Marca() {
  return (
    <div className="flex items-center gap-3 px-3 py-5">
      <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Boxes className="size-6" />
      </span>
      <div className="leading-tight">
        <p className="text-lg font-extrabold tracking-tight">VD ROCCO</p>
        <p className="text-xs text-muted-foreground">Endereçamento físico</p>
      </div>
    </div>
  );
}

/** Tela de bloqueio enquanto o cadastro aguarda aprovação do administrador. */
function Pendente() {
  const { perfil, sair, recarregarPerfil } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <Clock className="mx-auto size-8 text-primary" />
        <h1 className="mt-4 text-lg font-semibold">Cadastro em análise</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Olá {perfil?.nome || perfil?.email}. Sua conta precisa ser aprovada por um administrador antes de acessar o
          sistema.
        </p>
        <div className="mt-6 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => void recarregarPerfil()}>
            Verificar
          </Button>
          <Button variant="ghost" className="flex-1" onClick={() => void sair()}>
            Sair
          </Button>
        </div>
      </div>
    </main>
  );
}

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const navigate = useNavigate();
  const { carregando, usuario, perfil, iniciar, sair } = useAuth();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    iniciar();
  }, [iniciar]);

  useEffect(() => {
    if (!carregando && !usuario) void navigate({ to: "/auth" });
  }, [carregando, usuario, navigate]);

  if (carregando || !usuario)
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );

  if (perfil && perfil.status !== "ativo") return <Pendente />;

  return (
    <div className="min-h-screen bg-muted/30 lg:flex">
      <aside className="sticky top-0 hidden h-screen w-80 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 lg:flex">
        <Marca />
        <div className="mt-2 flex-1">
          <Navegacao />
        </div>
        <div className="border-t border-border px-3 py-3">
          <p className="truncate text-sm font-semibold">{perfil?.nome || perfil?.email}</p>
          <button
            onClick={() => void sair()}
            className="mt-2 flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-3.5" /> Sair
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4">
            <Sheet open={aberto} onOpenChange={setAberto}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 p-3">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <Marca />
                <Navegacao aoNavegar={() => setAberto(false)} />
                <button
                  onClick={() => void sair()}
                  className="mt-4 flex items-center gap-2 px-3 text-xs text-muted-foreground hover:text-foreground"
                >
                  <LogOut className="size-3.5" /> Sair
                </button>
              </SheetContent>
            </Sheet>
            <span className="flex items-center gap-2 lg:hidden">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Boxes className="size-4" />
              </span>
              <span className="text-base font-extrabold tracking-tight">VD ROCCO</span>
            </span>
            <span className="hidden text-xl font-extrabold tracking-tight lg:inline">VD ROCCO</span>
            <span className="hidden h-6 w-px bg-border lg:inline-block" />
            <h1 className="truncate text-base font-semibold tracking-tight text-muted-foreground">
              {title}
            </h1>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">{children}</main>
      </div>
    </div>
  );
}
