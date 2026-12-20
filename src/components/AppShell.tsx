import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Map, Search, History, LayoutDashboard, Upload, Users, Menu, LogOut,
  ChevronDown, Loader2, Clock, Download, Settings, Grid3X3,
  PackageCheck, PanelsTopLeft, ArrowLeftRight, UserCog, Sun, Moon, MoreHorizontal, ClipboardList, CalendarDays,
  Sparkles, X, PanelLeftOpen, PanelLeftClose, Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { aplicarTema, lerTema, salvarTema, type Tema } from "@/lib/tema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const nav = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, admin: false },
  { to: "/mapa", label: "Mapa de Endereçamento", icon: Map, admin: false },
  { to: "/enderecamento-dinamico", label: "Endereçamento Auxiliar", icon: PanelsTopLeft, admin: false },
  { to: "/pesquisa", label: "Pesquisa", icon: Search, admin: false },
  { to: "/caixas-fechadas", label: "Porta-Palete", icon: PackageCheck, admin: false },
  { to: "/reposicao", label: "Reposição", icon: ClipboardList, admin: false },
  { to: "/movimentacao", label: "Movimentação", icon: ArrowLeftRight, admin: false },
  { to: "/acompanhamento-semanal", label: "Acompanhamento Semanal", icon: CalendarDays, admin: false },
  { to: "/exportacoes", label: "Exportações", icon: Download, admin: false },
  { to: "/importacoes", label: "Importações", icon: Upload, admin: false },
  { to: "/historico", label: "Histórico", icon: History, admin: false },
  { to: "/usuarios", label: "Usuários", icon: Users, admin: true },
  { to: "/perfil", label: "Configurações do Usuário", icon: UserCog, admin: false },
  { to: "/configuracoes", label: "Configurações", icon: Settings, admin: false },
] as const;

function isAtivo(path: string, destino: string) {
  return destino === "/" ? path === "/" : path.startsWith(destino);
}

function Navegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const admin = useAuth((s) => s.admin);
  return (
    <nav className="flex flex-col gap-1">
      {nav.filter((n) => !n.admin || admin).map((n) => {
        const ativo = isAtivo(path, n.to);
        const Icon = n.icon;
        return (
          <Link
            key={n.to}
            to={n.to}
            {...(n.to === "/" ? { search: { painel: "1" } } : {})}
            onClick={aoNavegar}
            title={n.label}
            className={cn(
              "vd-nav-link group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-[background,color,transform] duration-200",
              ativo ? "bg-primary/10 text-primary shadow-[inset_2px_0_0_var(--primary)]" : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className={cn("size-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105", ativo && "text-primary")} />
            <span className="vd-nav-label min-w-0 flex-1">{n.label}</span>
            {ativo && <span className="size-1.5 rounded-full bg-primary" />}
          </Link>
        );
      })}
    </nav>
  );
}

function Marca({ compacto = false }: { compacto?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compacto ? "w-[116px] py-0" : "w-full px-3 py-6")}>
      <img src="/vd-ams-header.svg" alt="VD AMS — ROCCO" className={cn("h-auto object-contain", compacto ? "w-[104px]" : "w-[172px]")} />
      {!compacto && <span className="mt-4 h-px w-4/5 bg-gradient-to-r from-transparent via-primary/25 to-transparent" />}
    </div>
  );
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1]?.[0] ?? "" : "")).toUpperCase();
}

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
    <Button variant="ghost" size="icon" onClick={trocar}
      aria-label={tema === "escuro" ? "Ativar modo claro" : "Ativar modo escuro"}
      title={tema === "escuro" ? "Modo claro" : "Modo escuro"}
      className="size-9 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
      {tema === "escuro" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </Button>
  );
}

function MenuUsuario() {
  const perfil = useAuth((s) => s.perfil);
  const admin = useAuth((s) => s.admin);
  const sair = useAuth((s) => s.sair);
  const nome = perfil?.nome || perfil?.email || "Usuário";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button aria-label="Menu do usuário" className="flex items-center gap-2 rounded-lg border border-border/80 bg-card px-2 py-1.5 transition-colors hover:bg-muted">
          <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-[11px] font-bold text-primary">{iniciais(nome)}</span>
          <span className="hidden max-w-32 truncate text-xs font-medium text-foreground sm:block">{nome}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{iniciais(nome)}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{nome}</p>
            <p className="truncate text-xs text-muted-foreground">{perfil?.email}</p>
            <p className="text-[10px] font-bold uppercase text-primary">{admin ? "Administrador" : "Usuário"}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/perfil">Meu perfil</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/configuracoes">Configurações</Link></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void sair()}>Sair</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Pendente() {
  const perfil = useAuth((s) => s.perfil);
  const sair = useAuth((s) => s.sair);
  const recarregarPerfil = useAuth((s) => s.recarregarPerfil);
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <Clock className="mx-auto size-8 text-primary" />
        <h1 className="mt-4 text-lg font-semibold">Cadastro em análise</h1>
        <p className="mt-2 text-sm text-muted-foreground">Olá {perfil?.nome || perfil?.email}. Sua conta precisa ser aprovada por um administrador antes de acessar o sistema.</p>
        <div className="mt-6 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => void recarregarPerfil()}>Verificar</Button>
          <Button variant="ghost" className="flex-1" onClick={() => void sair()}>Sair</Button>
        </div>
      </div>
    </main>
  );
}

export function AppShell({ title, children, hideMobileTitle = false }: { title: string; children: ReactNode; hideMobileTitle?: boolean }) {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const carregando = useAuth((s) => s.carregando);
  const usuario = useAuth((s) => s.usuario);
  const perfil = useAuth((s) => s.perfil);
  const iniciar = useAuth((s) => s.iniciar);
  const sair = useAuth((s) => s.sair);
  const admin = useAuth((s) => s.admin);
  const [modulosAbertos, setModulosAbertos] = useState(false);
  const [assistenteAberto, setAssistenteAberto] = useState(false);
  const [buscaGlobal, setBuscaGlobal] = useState("");
  const [sidebarExpandida, setSidebarExpandida] = useState(false);

  useEffect(() => { iniciar(); }, [iniciar]);
  useEffect(() => {
    if (!carregando && !usuario) void navigate({ to: "/auth" });
  }, [carregando, usuario, navigate]);

  if (carregando || !usuario) return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="size-6 animate-spin text-primary" />
    </div>
  );
  if (perfil && perfil.status !== "ativo") return <Pendente />;

  const mobileNav = [
    { to: "/pesquisa", label: "Pesquisa", icon: Search },
    { to: "/mapa", label: "Mapa de Endereçamento", icon: Map },
    { to: "/caixas-fechadas", label: "Porta-Palete", icon: PackageCheck },
    { to: "/", label: "Painel", icon: LayoutDashboard },
  ] as const;

  const pageMeta = path.startsWith("/mapa")
    ? { icon: Map, section: "OPERAÇÃO", description: "Navegue por área, rua e rack para visualizar e editar os endereçamentos." }
    : path.startsWith("/pesquisa")
      ? { icon: Search, section: "CONSULTA E LOCALIZAÇÃO", description: "Encontre produtos, SKUs e endereços com rapidez." }
    : path.startsWith("/caixas-fechadas")
      ? { icon: PackageCheck, section: "GESTÃO DE ARMAZENAGEM", description: "Consulte e organize os volumes armazenados no porta-palete." }
      : path.startsWith("/enderecamento-dinamico")
        ? { icon: PanelsTopLeft, section: "OPERAÇÃO GUIADA", description: "Organize racks auxiliares e acompanhe a sincronização entre aparelhos." }
        : path.startsWith("/reposicao")
          ? { icon: ClipboardList, section: "ROTINA OPERACIONAL", description: "Organize as reposições e acompanhe as etapas da operação." }
          : path.startsWith("/movimentacao")
            ? { icon: ArrowLeftRight, section: "ENTRADAS E MOVIMENTAÇÕES", description: "Acompanhe entradas, volumes e endereços vinculados." }
            : path.startsWith("/acompanhamento-semanal")
              ? { icon: CalendarDays, section: "GESTÃO DE DESEMPENHO", description: "Compare a evolução semanal do endereçamento, acompanhe a fila pendente e registre os fechamentos." }
              : path.startsWith("/historico")
              ? { icon: History, section: "RASTREABILIDADE", description: "Consulte alterações e movimentações realizadas no sistema." }
              : path.startsWith("/importacoes")
                ? { icon: Upload, section: "GESTÃO DE DADOS", description: "Atualize as bases utilizadas pelo VD AMS." }
                : path.startsWith("/exportacoes")
                  ? { icon: Download, section: "GESTÃO DE DADOS", description: "Gere arquivos operacionais a partir das informações do sistema." }
                  : path.startsWith("/configuracoes")
                    ? { icon: Settings, section: "PREFERÊNCIAS DO SISTEMA", description: "Ajuste os recursos e comportamentos da aplicação." }
                    : path.startsWith("/perfil")
                      ? { icon: UserCog, section: "CONTA E ACESSO", description: "Gerencie seus dados e informações de acesso." }
                      : path.startsWith("/usuarios")
                        ? { icon: Users, section: "ADMINISTRAÇÃO", description: "Gerencie os usuários e suas permissões de acesso." }
                        : { icon: LayoutDashboard, section: "VISÃO GERAL", description: "Acompanhe os indicadores e a situação da operação." };
  const PageIcon = pageMeta.icon;

  return (
    <div className="vd-app-shell min-h-screen bg-background lg:flex">
      <video className="vd-background-video" autoPlay muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1}>
        <source src="/vd-ams-background.mp4" type="video/mp4" />
      </video>
      <aside className={cn("vd-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex", sidebarExpandida && "is-expanded")}>
        <div className="vd-rail-brand">
          <img src="/vd-ams-icon.svg" alt="VD AMS" />
          <span>VD AMS</span>
          <button type="button" onClick={() => setSidebarExpandida((v) => !v)} aria-label={sidebarExpandida ? "Recolher navegação" : "Expandir navegação"} title={sidebarExpandida ? "Recolher" : "Expandir"}>
            {sidebarExpandida ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
          </button>
        </div>
        <div className="vd-rail-caption"><span>WORKSPACE</span></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
          <Navegacao />
        </div>
        <div className="vd-rail-footer border-t border-sidebar-border px-2 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-[10px] font-bold text-primary">{iniciais(perfil?.nome || perfil?.email || "U")}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{perfil?.nome || perfil?.email}</p>
              <p className="text-[10px] text-muted-foreground">{admin ? "Acesso administrativo" : "Acesso operacional"}</p>
            </div>
            <button onClick={() => void sair()} aria-label="Sair" title="Sair" className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"><LogOut className="size-4" /></button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="vd-topbar sticky top-0 z-30 border-b border-border/70 bg-card/90 text-foreground backdrop-blur-2xl">
          <div className="flex h-[72px] items-center gap-3 px-3 sm:px-5 lg:px-7">
            <div className="lg:hidden"><Marca compacto /></div>
            <div className="vd-global-search hidden sm:flex">
              <Search className="size-4 shrink-0" />
              <input value={buscaGlobal} onChange={(e) => setBuscaGlobal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && buscaGlobal.trim()) void navigate({ to: "/pesquisa", search: { q: buscaGlobal.trim() } }); }} placeholder="Buscar SKU, produto ou endereço..." aria-label="Busca global" />
              <kbd>ENTER</kbd>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" className="vd-header-icon" aria-label="Notificações" title="Notificações"><Bell className="size-[17px]" /></button>
              <button type="button" onClick={() => setAssistenteAberto(true)} className="vd-ai-trigger"><Sparkles className="size-4" /><span>Assistente</span></button>
              <BotaoTema />
              <MenuUsuario />
            </div>
          </div>
        </header>

        <main className={cn("vd-main-content mx-auto w-full max-w-[1680px] flex-1 px-3 pb-28 pt-5 sm:px-6 sm:pt-6 lg:px-8 lg:pb-10", !path.startsWith("/pesquisa") && "page-enter")}>
          {!hideMobileTitle && (
            <section className={cn("vd-page-heading relative isolate mb-7 overflow-hidden py-3 sm:mb-8 sm:py-5", path.startsWith("/pesquisa") && "text-center")}>
              <div
                className="pointer-events-none absolute inset-y-0 left-[-1rem] right-[-1rem] -z-10 bg-transparent sm:left-[-1.5rem] sm:right-[-1.5rem] lg:left-[-2rem] lg:right-[-2rem]"
                aria-hidden="true"
              />
              <div className="pointer-events-none absolute -right-2 top-1/2 -z-0 -translate-y-1/2 text-primary/[0.055]" aria-hidden="true">
                <PageIcon className="size-28 sm:size-36 lg:size-40" strokeWidth={0.9} />
              </div>
              <div className={cn("relative flex min-h-[4.5rem] items-center", path.startsWith("/pesquisa") && "justify-center")}>
                <div className={cn("min-w-0 border-l-[3px] border-primary py-1 pl-4 sm:pl-5", path.startsWith("/pesquisa") && "animate-[pesquisa-heading-in_1500ms_cubic-bezier(.16,1,.3,1)_both] border-l-0 pl-0 text-center [will-change:opacity,transform]")}>
                  <p className={cn("flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-primary sm:text-[10px]", path.startsWith("/pesquisa") && "justify-center")}>
                    <span>VD AMS</span>
                    <span className="text-primary/45">/</span>
                    <span>{pageMeta.section}</span>
                  </p>
                  <h1 className={cn("mt-1 truncate text-[26px] font-semibold tracking-[-0.04em] text-foreground sm:text-[32px]", path.startsWith("/pesquisa") && "bg-gradient-to-r from-primary via-foreground to-primary bg-clip-text text-[34px] font-extrabold tracking-[-0.055em] text-transparent drop-shadow-[0_5px_18px_rgba(30,90,170,0.13)] sm:text-[42px]")}>{title}</h1>
                  <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground sm:text-xs">{pageMeta.description}</p>
                </div>
              </div>
              {path.startsWith("/pesquisa") && <style>{`@keyframes pesquisa-heading-in { from { opacity: 0; transform: translate3d(0, 32px, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }`}</style>}
            </section>
          )}
          {children}
        </main>
      </div>

<>
      {assistenteAberto && <div className="vd-ai-backdrop" onClick={() => setAssistenteAberto(false)} />}
      <aside className={cn("vd-ai-panel", assistenteAberto && "is-open")} aria-hidden={!assistenteAberto}>
        <div className="vd-ai-panel-head"><div className="flex items-center gap-3"><span className="vd-ai-orb"><Sparkles className="size-5" /></span><div><strong>Assistente VD AMS</strong><small>Central de apoio operacional</small></div></div><button type="button" onClick={() => setAssistenteAberto(false)} aria-label="Fechar assistente"><X className="size-4" /></button></div>
        <div className="vd-ai-welcome"><span className="vd-ai-orb vd-ai-orb-large"><Sparkles className="size-6" /></span><h3>Como posso ajudar?</h3><p>Encontre rapidamente uma área do sistema ou acesse uma rotina operacional.</p></div>
        <div className="vd-ai-shortcuts"><span>ATALHOS RÁPIDOS</span><button onClick={() => { setAssistenteAberto(false); void navigate({ to: "/pesquisa" }); }}>Pesquisar um produto <Search className="size-4" /></button><button onClick={() => { setAssistenteAberto(false); void navigate({ to: "/mapa" }); }}>Abrir mapa de endereçamento <Map className="size-4" /></button><button onClick={() => { setAssistenteAberto(false); void navigate({ to: "/caixas-fechadas" }); }}>Consultar porta-palete <PackageCheck className="size-4" /></button></div>
        <div className="vd-ai-note">O painel de assistente está preparado visualmente. A conexão com IA será integrada em uma etapa própria, sem simular respostas.</div>
      </aside>
      </>
            <nav aria-label="Navegação principal mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(15,35,65,0.08)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {mobileNav.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const ativo = isAtivo(path, item.to);
            return <Link key={item.to} to={item.to} {...(item.to === "/" ? { search: { painel: "1" } } : {})} className={cn("flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors", ativo ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
              <span className={cn("grid size-8 place-items-center rounded-xl transition-colors", ativo && "bg-primary/10")}><Icon className="size-[19px]" /></span>
              <span>{item.label}</span>
            </Link>;
          })}
          <button type="button" onClick={() => setModulosAbertos(true)} className="flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground">
            <span className="grid size-8 place-items-center rounded-xl"><MoreHorizontal className="size-[19px]" /></span>
            <span>Módulos</span>
          </button>
          {mobileNav.slice(2).map((item) => {
            const Icon = item.icon;
            const ativo = isAtivo(path, item.to);
            return <Link key={item.to} to={item.to} {...(item.to === "/" ? { search: { painel: "1" } } : {})} className={cn("flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors", ativo ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
              <span className={cn("grid size-8 place-items-center rounded-xl transition-colors", ativo && "bg-primary/10")}><Icon className="size-[19px]" /></span>
              <span>{item.label}</span>
            </Link>;
          })}
        </div>
      </nav>

      <Sheet open={modulosAbertos} onOpenChange={setModulosAbertos}>
        <SheetContent side="bottom" className="max-h-[82dvh] rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetTitle className="mb-4 text-left text-base font-semibold">Todos os módulos</SheetTitle>
          <div className="grid grid-cols-2 gap-2 overflow-y-auto pb-2">
            {nav.filter((n) => !n.admin || admin).map((n) => {
              const Icon = n.icon;
              const ativo = isAtivo(path, n.to);
              return <Link key={n.to} to={n.to} {...(n.to === "/" ? { search: { painel: "1" } } : {})} onClick={() => setModulosAbertos(false)} className={cn("flex min-h-14 items-center gap-3 rounded-xl border border-border px-3 py-2 text-xs font-medium transition-colors", ativo ? "border-primary/40 bg-primary/5 text-primary" : "bg-card hover:bg-muted")}>
                <Icon className="size-[18px] shrink-0" /><span>{n.label}</span>
              </Link>;
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}