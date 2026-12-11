/**
 * Configurações do usuário — dados da CONTA (nome, e-mail, senha, preferências
 * e sessão). Nada aqui altera dados operacionais do estoque.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Bell,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  Monitor,
  Palette,
  Shield,
  ShieldCheck,
  User,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useApp } from "@/lib/store";
import { AvatarColaborador, AVATAR_PADRAO, AVATAR_OPCOES, type AvatarConfig } from "@/components/AvatarColaborador";
import { ForgeEditor } from "humanforge/forge2d/ForgeEditor";
import type { AvatarConfig as Forge2DConfig } from "humanforge/forge2d";

export const Route = createFileRoute("/perfil")({
  head: () => ({
    meta: [
      { title: "Configurações do usuário — VD ROCCO" },
      {
        name: "description",
        content:
          "Gerencie seu perfil, e-mail, senha, preferências, notificações e sessão no VD ROCCO LITORAL.",
      },
      { property: "og:title", content: "Configurações do usuário — VD ROCCO" },
      { property: "og:description", content: "Perfil, segurança, preferências e sessão." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Perfil,
});

const K_TEMA = "rocco.tema";
const K_NOTIF = "rocco.notificacoes";

type Notificacoes = { estoque: boolean; naoEnderecados: boolean; sincronizacao: boolean };
const NOTIF_PADRAO: Notificacoes = { estoque: true, naoEnderecados: true, sincronizacao: true };

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1]?.[0] ?? "") : "")).toUpperCase();
}

const dataBr = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

function Secao({
  icone: Icone,
  titulo,
  descricao,
  children,
}: {
  icone: typeof User;
  titulo: string;
  descricao?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <header className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icone className="size-4.5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{titulo}</h2>
          {descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}
        </div>
      </header>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Perfil() {
  const navigate = useNavigate();
  const { usuario, perfil, admin, recarregarPerfil, sair } = useAuth();
  const { config, setConfig, sincronizando, pendentes, ultimaSync } = useApp();

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmaSenha, setConfirmaSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [escuro, setEscuro] = useState(false);
  const [notif, setNotif] = useState<Notificacoes>(NOTIF_PADRAO);
  const [avatar, setAvatar] = useState<AvatarConfig>(AVATAR_PADRAO);
  const [avatarCarregado, setAvatarCarregado] = useState(false);
  const [usarHumanForge, setUsarHumanForge] = useState(false);

  useEffect(() => {
    setNome(perfil?.nome ?? "");
    setEmail(perfil?.email ?? usuario?.email ?? "");
    if (perfil) { setAvatar({ ...AVATAR_PADRAO, ...(perfil.avatar_config ?? {}) } as AvatarConfig); setAvatarCarregado(true); }
  }, [perfil, usuario]);

  useEffect(() => {
    const tema = localStorage.getItem(K_TEMA) === "escuro";
    setEscuro(tema);
    document.documentElement.classList.toggle("dark", tema);
    try {
      setNotif({ ...NOTIF_PADRAO, ...JSON.parse(localStorage.getItem(K_NOTIF) ?? "{}") });
    } catch {
      setNotif(NOTIF_PADRAO);
    }
  }, []);

  const trocarTema = (v: boolean) => {
    setEscuro(v);
    localStorage.setItem(K_TEMA, v ? "escuro" : "claro");
    document.documentElement.classList.toggle("dark", v);
  };

  const trocarNotif = (chave: keyof Notificacoes, v: boolean) => {
    const proximo = { ...notif, [chave]: v };
    setNotif(proximo);
    localStorage.setItem(K_NOTIF, JSON.stringify(proximo));
  };

  const salvarAvatar = async () => {
    if (!usuario) return;
    setOcupado("avatar");
    const { error } = await supabase.from("profiles").update({ avatar_config: avatar }).eq("id", usuario.id);
    setOcupado(null);
    if (error) return void toast.error(error.message);
    await recarregarPerfil();
    toast.success("Seu avatar foi salvo!");
  };

  const salvarNome = async () => {
    if (!usuario) return;
    if (nome.trim().length < 2) {
      toast.error("Informe seu nome completo.");
      return;
    }
    setOcupado("nome");
    const { error } = await supabase
      .from("profiles")
      .update({ nome: nome.trim() })
      .eq("id", usuario.id);
    setOcupado(null);
    if (error) return void toast.error(error.message);
    await recarregarPerfil();
    toast.success("Perfil atualizado.");
  };

  const salvarEmail = async () => {
    const novo = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novo)) {
      toast.error("Informe um e-mail válido.");
      return;
    }
    if (novo.toLowerCase() === (usuario?.email ?? "").toLowerCase()) {
      toast.info("Este já é o e-mail da conta.");
      return;
    }
    setOcupado("email");
    const { error } = await supabase.auth.updateUser({ email: novo });
    setOcupado(null);
    if (error) return void toast.error(error.message);
    toast.success("Enviamos uma confirmação para o novo e-mail.");
  };

  const trocarSenha = async () => {
    if (!usuario?.email) return;
    if (novaSenha.length < 6) {
      toast.error("A nova senha precisa ter ao menos 6 caracteres.");
      return;
    }
    if (novaSenha !== confirmaSenha) {
      toast.error("A confirmação não confere com a nova senha.");
      return;
    }
    setOcupado("senha");
    const { error: erroAtual } = await supabase.auth.signInWithPassword({
      email: usuario.email,
      password: senhaAtual,
    });
    if (erroAtual) {
      setOcupado(null);
      return void toast.error("Senha atual incorreta.");
    }
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    setOcupado(null);
    if (error) return void toast.error(error.message);
    setSenhaAtual("");
    setNovaSenha("");
    setConfirmaSenha("");
    toast.success("Senha alterada.");
  };

  const sairTodos = async () => {
    setOcupado("global");
    await supabase.auth.signOut({ scope: "global" });
    setOcupado(null);
    await navigate({ to: "/auth" });
  };

  const trocarUsuario = async () => {
    await sair();
    await navigate({ to: "/auth" });
  };

  const nomeExibido = perfil?.nome || perfil?.email || usuario?.email || "Usuário";

  return (
    <AppShell title="Configurações do usuário">
      <div className="grid gap-4 lg:grid-cols-2">
        <Secao icone={UserCog} titulo="Meu avatar" descricao="Monte seu personagem. A administração associa sua conta ao nome na lista de colaboradores.">
          <div className="flex flex-col items-center gap-4 rounded-xl bg-muted/40 p-4 sm:flex-row sm:items-start">
            <AvatarColaborador config={avatar} tamanho={164} className="shadow-lg ring-4 ring-background" />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-sm font-semibold">Seu personagem</p>
              <p className="mt-1 text-xs text-muted-foreground">A prévia muda na hora. Salve para guardar seu avatar no perfil.</p>
              <Button className="mt-3" onClick={() => void salvarAvatar()} disabled={!avatarCarregado || ocupado === "avatar"}>
                {ocupado === "avatar" && <Loader2 className="size-4 animate-spin" />} Salvar avatar
              </Button>
              <Button className="ml-2 mt-3" size="sm" variant="ghost" onClick={() => setAvatar(AVATAR_PADRAO)}>Restaurar padrão</Button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
            <div><p className="text-sm font-semibold">Novo editor 2D — HumanForge</p><p className="text-xs text-muted-foreground">Teste o novo estilo sem apagar o avatar anterior.</p></div>
            <Button type="button" size="sm" variant={usarHumanForge ? "default" : "outline"} onClick={() => setUsarHumanForge(v => !v)}>{usarHumanForge ? "Voltar ao editor antigo" : "Experimentar HumanForge"}</Button>
          </div>
          {usarHumanForge ? (
            <div className="mt-3 overflow-hidden rounded-2xl border border-border" style={{ height: "min(760px, 78vh)", minHeight: 560 }}>
              <ForgeEditor
                defaultValue={avatar && "schema" in (avatar as object) ? avatar as unknown as Forge2DConfig : undefined}
                onSave={async (novo) => {
                  if (!usuario) return;
                  setOcupado("avatar");
                  const { error } = await supabase.from("profiles").update({ avatar_config: novo as unknown as import("@/integrations/supabase/types").Json }).eq("id", usuario.id);
                  setOcupado(null);
                  if (error) return void toast.error(error.message);
                  setAvatar(novo as unknown as AvatarConfig);
                  await recarregarPerfil();
                  toast.success("Avatar HumanForge salvo no perfil!");
                }}
                style={{ width: "100%", height: "100%" }}
              />
            </div>
          ) : (
            <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium">Formato do personagem</p>
              <div className="grid grid-cols-3 gap-2">
                {([{valor:"feminino",titulo:"Feminino"},{valor:"masculino",titulo:"Masculino"},{valor:"neutro",titulo:"Neutro"}] as const).map(op => (
                  <button key={op.valor} type="button" onClick={() => setAvatar(v => ({...v,genero:op.valor}))} aria-pressed={avatar.genero===op.valor}
                    className={`flex flex-col items-center gap-1 rounded-xl border-2 p-2 transition-all ${avatar.genero===op.valor ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}>
                    <AvatarColaborador config={{...avatar,genero:op.valor}} tamanho={70} className="rounded-2xl"/>
                    <span className="text-[11px] font-medium">{op.titulo}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium">Penteado</p>
              <div className="grid grid-cols-3 gap-2">
                {([{valor:"curto",titulo:"Curto"},{valor:"degradê",titulo:"Degradê"},{valor:"franja",titulo:"Franja"},{valor:"medio",titulo:"Médio"},{valor:"longo",titulo:"Longo"},{valor:"ondulado",titulo:"Ondulado"},{valor:"cacheado",titulo:"Cacheado"},{valor:"crespo",titulo:"Crespo"},{valor:"afro",titulo:"Black"},{valor:"coque",titulo:"Coque"},{valor:"rabo",titulo:"Rabo de cavalo"},{valor:"careca",titulo:"Careca"}] as const).map(op => (
                  <button key={op.valor} type="button" onClick={() => setAvatar(v => ({...v,penteado:op.valor}))} aria-pressed={avatar.penteado===op.valor}
                    className={`flex flex-col items-center gap-1 rounded-xl border-2 p-2 transition-all ${avatar.penteado===op.valor ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}>
                    <AvatarColaborador config={{...avatar,penteado:op.valor}} tamanho={70} className="rounded-2xl"/>
                    <span className="text-[11px] font-medium">{op.titulo}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium">Acessórios de rosto</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { valor: "nenhum", titulo: "Sem acessório" },
                  { valor: "oculos", titulo: "Óculos clássico" },
                  { valor: "oculos-redondo", titulo: "Óculos redondo" },
                ] as const).map((opcao) => (
                  <button
                    key={opcao.valor}
                    type="button"
                    onClick={() => setAvatar(v => ({ ...v, acessorio: opcao.valor }))}
                    aria-pressed={avatar.acessorio === opcao.valor}
                    className={`group flex min-w-0 flex-col items-center gap-2 rounded-xl border-2 p-2 transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:bg-primary/5 ${avatar.acessorio === opcao.valor ? "border-primary bg-primary/10 shadow-sm" : "border-border bg-background"}`}
                  >
                    <AvatarColaborador config={{ ...avatar, acessorio: opcao.valor }} tamanho={76} className="rounded-2xl shadow-sm ring-1 ring-black/5" />
                    <span className="text-center text-[11px] font-medium leading-tight">{opcao.titulo}</span>
                    {avatar.acessorio === opcao.valor && <span className="text-[10px] font-semibold text-primary">Selecionado</span>}
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium">Barba e bigode</p>
              <div className="grid grid-cols-4 gap-2">
                {([{valor:"nenhuma",titulo:"Nenhuma"},{valor:"curta",titulo:"Barba curta"},{valor:"cheia",titulo:"Barba cheia"},{valor:"bigode",titulo:"Bigode"},{valor:"bigode-fino",titulo:"Bigode fino"},{valor:"bigode-chevron",titulo:"Chevron"},{valor:"cavanhaque",titulo:"Cavanhaque"},{valor:"barba-cavanhaque",titulo:"Barba + cavanhaque"}] as const).map(op => (
                  <button key={op.valor} type="button" onClick={() => setAvatar(v => ({...v,barba:op.valor}))} aria-pressed={avatar.barba===op.valor}
                    className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 p-1.5 transition-all ${avatar.barba===op.valor ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}>
                    <AvatarColaborador config={{...avatar,barba:op.valor}} tamanho={64} className="rounded-xl"/>
                    <span className="text-[10px] font-medium">{op.titulo}</span>
                  </button>
                ))}
              </div>
            </div>
          <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium">Cílios</p>
              <div className="grid grid-cols-2 gap-2">
                {[{valor:false,titulo:"Naturais"},{valor:true,titulo:"Cílios destacados"}].map(op => (
                  <button key={String(op.valor)} type="button" onClick={() => setAvatar(v => ({...v,cilios:op.valor}))} aria-pressed={avatar.cilios===op.valor}
                    className={`flex flex-col items-center gap-1 rounded-xl border-2 p-2 transition-all ${avatar.cilios===op.valor ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}>
                    <AvatarColaborador config={{...avatar,cilios:op.valor}} tamanho={70} className="rounded-2xl"/>
                    <span className="text-[11px] font-medium">{op.titulo}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <div><p className="mb-2 text-xs font-medium">Tom de pele</p><div className="flex flex-wrap gap-2">{AVATAR_OPCOES.pele.map(c => <button key={c} type="button" aria-label={`Tom de pele ${c}`} onClick={() => setAvatar(v => ({...v, pele:c}))} className={`size-8 rounded-full border-2 ${avatar.pele===c ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{backgroundColor:c}} />)}</div></div>
            <div><p className="mb-2 text-xs font-medium">Cor do cabelo</p><div className="flex flex-wrap gap-2">{AVATAR_OPCOES.cabelo.map(c => <button key={c} type="button" aria-label={`Cor de cabelo ${c}`} onClick={() => setAvatar(v => ({...v, cabelo:c}))} className={`size-8 rounded-full border-2 ${avatar.cabelo===c ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{backgroundColor:c}} />)}</div></div>
            <div><p className="mb-2 text-xs font-medium">Cor dos olhos</p><div className="flex flex-wrap gap-2">{AVATAR_OPCOES.olhos.map(c => <button key={c} type="button" aria-label={`Cor dos olhos ${c}`} onClick={() => setAvatar(v => ({...v, olhos:c}))} className={`size-8 rounded-full border-2 ${avatar.olhos===c ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{backgroundColor:c}} />)}</div></div>
          </div>

            </>
          )}
        </Secao>
        <Secao icone={User} titulo="Meu perfil" descricao="Dados da sua conta de acesso.">
          <div className="flex items-center gap-3">
            <AvatarColaborador config={avatar} tamanho={64} className="rounded-2xl shadow-sm" />
            <div className="min-w-0 text-xs text-muted-foreground">
              <p className="truncate text-sm font-semibold text-foreground">{nomeExibido}</p>
              <p className="truncate">{perfil?.email ?? usuario?.email}</p>
              <p className="mt-0.5 flex items-center gap-1 font-semibold text-primary uppercase">
                {admin && <ShieldCheck className="size-3.5" />}
                {admin ? "Administrador" : "Usuário"}
              </p>
            </div>
          </div>

          <label className="mt-4 block text-xs font-medium text-muted-foreground">
            Nome
            <Input className="mt-1" value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <Button className="mt-3" onClick={() => void salvarNome()} disabled={ocupado === "nome"}>
            {ocupado === "nome" && <Loader2 className="size-4 animate-spin" />} Salvar nome
          </Button>

          <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-muted-foreground">Status da conta</dt>
              <dd className="font-semibold">{perfil?.status ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Conta criada em</dt>
              <dd className="font-semibold">{dataBr(perfil?.created_at)}</dd>
            </div>
          </dl>
        </Secao>

        <Secao icone={Mail} titulo="E-mail da conta" descricao="Usado para entrar no sistema.">
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
          <Button
            className="mt-3"
            variant="outline"
            onClick={() => void salvarEmail()}
            disabled={ocupado === "email"}
          >
            {ocupado === "email" && <Loader2 className="size-4 animate-spin" />} Alterar e-mail
          </Button>
          <p className="mt-2 text-[11px] text-muted-foreground">
            A troca só é concluída depois da confirmação enviada por e-mail.
          </p>
        </Secao>

        <Secao icone={Shield} titulo="Segurança" descricao="Alterar senha e encerrar sessões.">
          <div className="space-y-2">
            <Input
              type={verSenha ? "text" : "password"}
              placeholder="Senha atual"
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              autoComplete="current-password"
            />
            <Input
              type={verSenha ? "text" : "password"}
              placeholder="Nova senha"
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              autoComplete="new-password"
            />
            <Input
              type={verSenha ? "text" : "password"}
              placeholder="Confirmar nova senha"
              value={confirmaSenha}
              onChange={(e) => setConfirmaSenha(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => void trocarSenha()} disabled={ocupado === "senha"}>
              {ocupado === "senha" && <Loader2 className="size-4 animate-spin" />} Alterar senha
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setVerSenha((v) => !v)}>
              {verSenha ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              {verSenha ? "Ocultar" : "Mostrar"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void sairTodos()} disabled={ocupado === "global"}>
              Sair de todos os dispositivos
            </Button>
          </div>
        </Secao>

        <Secao icone={Palette} titulo="Preferências" descricao="Valem apenas para você, neste dispositivo.">
          <label className="flex items-center justify-between gap-4 py-1.5">
            <span className="text-sm">Tema escuro</span>
            <Switch checked={escuro} onCheckedChange={trocarTema} />
          </label>
          <label className="flex items-center justify-between gap-4 py-1.5">
            <span className="text-sm">
              Aceitar códigos que não existem na base
              <span className="block text-xs text-muted-foreground">Vale para a bipagem.</span>
            </span>
            <Switch
              checked={config.permitirCodigosNovos}
              onCheckedChange={(v) => setConfig({ permitirCodigosNovos: v })}
            />
          </label>
        </Secao>

        <Secao icone={Bell} titulo="Notificações" descricao="Escolha quais avisos deseja receber.">
          {(
            [
              ["estoque", "Alterações de estoque"],
              ["naoEnderecados", "Produtos não endereçados"],
              ["sincronizacao", "Sincronização"],
            ] as const
          ).map(([chave, rotulo]) => (
            <label key={chave} className="flex items-center justify-between gap-4 py-1.5">
              <span className="text-sm">{rotulo}</span>
              <Switch checked={notif[chave]} onCheckedChange={(v) => trocarNotif(chave, v)} />
            </label>
          ))}
        </Secao>

        <Secao icone={Monitor} titulo="Sessão e acesso" descricao="Situação da conta neste aparelho.">
          <dl className="grid gap-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Conectado como</dt>
              <dd className="truncate font-semibold">{perfil?.email ?? usuario?.email}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Último acesso</dt>
              <dd className="font-semibold">{dataBr(perfil?.ultimo_acesso)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Sincronização</dt>
              <dd className="font-semibold">
                {sincronizando
                  ? "Sincronizando…"
                  : pendentes > 0
                    ? `${pendentes} pendente(s)`
                    : ultimaSync
                      ? `Sincronizado ${dataBr(new Date(ultimaSync).toISOString())}`
                      : "Não sincronizado"}
              </dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void trocarUsuario()}>
              <UserCog className="size-4" /> Trocar usuário
            </Button>
            <Button variant="ghost" onClick={() => void trocarUsuario()}>
              <LogOut className="size-4" /> Sair da conta
            </Button>
          </div>
        </Secao>

        <Secao
          icone={ShieldCheck}
          titulo="Privacidade e dados"
          descricao="O que o sistema guarda sobre você."
        >
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            <li>Nome, e-mail, status da conta e data do último acesso.</li>
            <li>Preferências de tema e notificações ficam apenas neste aparelho.</li>
            <li>A senha nunca é exibida nem armazenada pelo sistema.</li>
            <li>
              Dados do estoque (produtos, endereços, caixas e movimentações) não pertencem ao seu
              perfil e não mudam ao editar a conta.
            </li>
            <li>Para desativar sua conta, peça a um administrador na aba Usuários.</li>
          </ul>
        </Secao>
      </div>
    </AppShell>
  );
}
