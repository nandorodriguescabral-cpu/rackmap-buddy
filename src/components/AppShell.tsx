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
  ChevronDown,
  Loader2,
  Clock,
  Download,
  Settings,
  HelpCircle,
  Grid3X3,
  PackageCheck,
  PanelsTopLeft,
  ArrowLeftRight,
  UserCog,
  Sun,
  Moon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { aplicarTema, lerTema, salvarTema, type Tema } from "@/lib/tema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const nav = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, cor: "text-primary", admin: false },
  { to: "/mapa", label: "Mapa", icon: Map, cor: "text-success", admin: false },
  { to: "/enderecamento-dinamico", label: "Endereçamento Dinâmico", icon: PanelsTopLeft, cor: "text-primary", admin: false },
  { to: "/pesquisa", label: "Pesquisa", icon: Search, cor: "text-warning", admin: false },
  { to: "/layout-interno", label: "Layout Interno", icon: Grid3X3, cor: "text-success", admin: false },
  { to: "/caixas-fechadas", label: "Porta-Palete", icon: PackageCheck, cor: "text-warning", admin: false },
  { to: "/movimentacao", label: "Movimentação", icon: ArrowLeftRight, cor: "text-primary", admin: false },
  { to: "/importacoes", label: "Importações", icon: Upload, cor: "text-warning", admin: false },
  { to: "/historico", label: "Histórico", icon: History, cor: "text-success", admin: false },
  { to: "/exportacoes", label: "Exportações", icon: Download, cor: "text-primary", admin: false },
  { to: "/ajuda", label: "Ajuda", icon: HelpCircle, cor: "text-success", admin: false },
  { to: "/usuarios", label: "Usuários", icon: Users, cor: "text-warning", admin: true },
  { to: "/perfil", label: "Configurações do Usuário", icon: UserCog, cor: "text-primary", admin: false },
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
              search={n.to === "/" ? { painel: "1" } : undefined}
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

function Marca({ compacto = false, emAzul = false }: { compacto?: boolean; emAzul?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3", compacto ? "" : "px-3 py-5")}>
      <span
        className={cn(
          "flex items-center justify-center rounded-2xl",
          emAzul ? "bg-primary-foreground/15 text-primary-foreground" : "bg-primary text-primary-foreground",
          compacto ? "size-9" : "size-11",
        )}
      >
        <Boxes className={compacto ? "size-5" : "size-6"} />
      </span>
      <div className="text-center leading-none">
        <p
          className={cn(
            "font-extrabold tracking-tight underline decoration-2 underline-offset-4",
            compacto ? "text-base" : "text-lg",
          )}
        >
          VD ROCCO
        </p>
        <p
          className={cn(
            "mt-1 font-semibold tracking-[0.35em]",
            emAzul ? "text-primary-foreground/70" : "text-muted-foreground",
            compacto ? "text-[9px]" : "text-[10px]",
          )}
        >
          LITORAL
        </p>
      </div>
    </div>
  );
}

/** Iniciais do usuário logado (nunca fixas). */
function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  const a = partes[0]?.[0] ?? "";
  const b = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? "") : "";
  return (a + b).toUpperCase();
}

/** Alterna claro/escuro e guarda a preferência no aparelho. */
function BotaoTema() {
  const [tema, setTema] = useState<Tema>("claro");

  useEffect(() => {
    const atual = lerTema();
    setTema(atual);
    aplicarTema(atual);
  }, []);

  const trocar = () => {
    const novo: Tema = tema === "escuro" ? "claro" : "escuro";
    setTema(novo);
    salvarTema(novo);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={trocar}
      aria-label={tema === "escuro" ? "Ativar modo claro" : "Ativar modo escuro"}
      title={tema === "escuro" ? "Modo claro" : "Modo escuro"}
      className="text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
    >
      {tema === "escuro" ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </Button>
  );
}

function MenuUsuario() {
  const { perfil, admin, sair } = useAuth();
  const nome = perfil?.nome || perfil?.email || "Usuário";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Menu do usuário"
          className="flex items-center gap-1.5 rounded-full py-1 pr-2 pl-1 hover:bg-primary-foreground/15"
        >
          <span className="flex size-9 items-center justify-center rounded-full bg-primary-foreground/20 text-xs font-bold text-primary-foreground">
            {iniciais(nome)}
          </span>
          <ChevronDown className="size-4 text-primary-foreground/80" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="flex size-10 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
            {iniciais(nome)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{nome}</p>
            <p className="truncate text-xs text-muted-foreground">{perfil?.email}</p>
            <p className="text-[10px] font-bold text-primary uppercase">
              {admin ? "Administrador" : "Usuário"}
            </p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/perfil">Meu perfil</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/configuracoes">Configurações</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void sair()}>Sair</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
        {/* área rolável: nenhum item pode ficar fora da tela */}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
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
        <header className="sticky top-0 z-30 bg-primary text-primary-foreground shadow-sm">
          <div className="flex h-16 items-center gap-3 px-4">
            <Sheet open={aberto} onOpenChange={setAberto}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground lg:hidden"
                  aria-label="Abrir menu"
                >
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="flex w-80 flex-col p-3">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <Marca />
                {/* área rolável: no celular o menu inteiro precisa ser alcançável */}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <Navegacao aoNavegar={() => setAberto(false)} />
                </div>
                <button
                  onClick={() => void sair()}
                  className="mt-3 flex shrink-0 items-center gap-2 px-3 pb-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <LogOut className="size-3.5" /> Sair
                </button>
              </SheetContent>
            </Sheet>
            <Marca compacto emAzul />
            <span className="hidden h-8 w-px bg-primary-foreground/30 sm:inline-block" />
            <h1 className="truncate text-base font-semibold tracking-tight text-primary-foreground/90">
              {title}
            </h1>
            <div className="ml-auto flex items-center gap-1">
              <BotaoTema />
              <MenuUsuario />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">{children}</main>
      </div>
    </div>
  );
}
