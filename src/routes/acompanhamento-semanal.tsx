import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CalendarDays, CheckCircle2, Clock3, RefreshCw, Target, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { skusDaPosicao } from "@/lib/sku";

export const Route = createFileRoute("/acompanhamento-semanal")({
  head: () => ({ meta: [{ title: "Acompanhamento semanal — VD AMS" }, { name: "description", content: "Evolução semanal do endereçamento, metas, pendências e produtividade." }] }),
  component: AcompanhamentoSemanal,
});

type Registro = {
  id: string;
  tipo: string;
  acao: string;
  sku: string | null;
  usuario_nome: string | null;
  detalhes: Record<string, unknown> | null;
  created_at: string;
};

type Snapshot = {
  id: string;
  weekKey: string;
  kind: "abertura" | "fechamento";
  pendingSkus: string[];
  totalEmEstoque: number;
  enderecados: number;
  created_at: string;
};

const inicioSemana = (data: Date) => {
  const d = new Date(data.getFullYear(), data.getMonth(), data.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};
const chaveSemana = (data: Date) => {
  const d = inicioSemana(data);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fimSemana = (inicio: Date) => {
  const d = new Date(inicio);
  d.setDate(d.getDate() + 6);
  return d;
};
const fmt = (n: number) => n.toLocaleString("pt-BR");
const fmtPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const dataCurta = (valor: Date | string) => new Date(valor).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function AcompanhamentoSemanal() {
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const posicoes = useApp((s) => s.posicoes);
  const materiais = useApp((s) => s.materiais);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const hoje = new Date();
  const semana = inicioSemana(hoje);
  const weekKey = chaveSemana(hoje);
  const semanaFim = fimSemana(semana);

  const enderecadosAgora = useMemo(() => new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo))), [posicoes]);
  const materiaisEmEstoque = useMemo(() => materiais.filter((m) => (m.estoque ?? 0) > 0), [materiais]);
  const pendentesAgora = useMemo(() => materiaisEmEstoque.filter((m) => !enderecadosAgora.has(m.sku)), [materiaisEmEstoque, enderecadosAgora]);
  const pendentesSet = useMemo(() => new Set(pendentesAgora.map((m) => m.sku)), [pendentesAgora]);

  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const desde = new Date();
      desde.setDate(desde.getDate() - 7 * 12);
      const { data, error } = await supabase.from("historico")
        .select("id,tipo,acao,sku,usuario_nome,detalhes,created_at")
        .gte("created_at", desde.toISOString())
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      const linhas = (data ?? []) as unknown as Registro[];
      setRegistros(linhas);
      const salvos: Snapshot[] = linhas
        .filter((r) => r.tipo === "administracao" && String(r.acao).startsWith("Snapshot semanal de endereçamento"))
        .map((r) => {
          const d = (r.detalhes ?? {}) as Record<string, unknown>;
          return {
            id: r.id,
            weekKey: String(d["weekKey"] ?? ""),
            kind: d["kind"] === "fechamento" ? "fechamento" : "abertura",
            pendingSkus: Array.isArray(d["pendingSkus"]) ? d["pendingSkus"].map(String) : [],
            totalEmEstoque: Number(d["totalEmEstoque"] ?? 0),
            enderecados: Number(d["enderecados"] ?? 0),
            created_at: r.created_at,
          };
        });
      setSnapshots(salvos);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar o acompanhamento semanal.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { if (!pronto) void carregar(); }, [pronto, carregar]);
  useEffect(() => { void carregarDados(); }, [carregarDados]);

  const snapshotAbertura = snapshots.find((s) => s.weekKey === weekKey && s.kind === "abertura");
  const snapshotFechamento = snapshots.find((s) => s.weekKey === weekKey && s.kind === "fechamento");

  const gravarSnapshot = async (kind: "abertura" | "fechamento") => {
    const { usuario, perfil } = useAuth.getState();
    if (!usuario) { toast.error("Entre novamente para registrar o acompanhamento."); return; }
    if (kind === "abertura" && snapshotAbertura) return;
    if (kind === "fechamento" && snapshotFechamento) return;
    setSalvando(true);
    try {
      const { error } = await supabase.from("historico").insert({
        user_id: usuario.id,
        usuario_nome: perfil?.nome || perfil?.email || usuario.email || "",
        tipo: "administracao",
        acao: kind === "abertura" ? "Snapshot semanal de endereçamento · abertura" : "Snapshot semanal de endereçamento · fechamento",
        detalhes: {
          origem: "acompanhamento_semanal",
          weekKey,
          kind,
          pendingSkus: pendentesAgora.map((m) => m.sku),
          totalEmEstoque: materiaisEmEstoque.length,
          enderecados: materiaisEmEstoque.length - pendentesAgora.length,
        } as never,
      } as never);
      if (error) throw error;
      await carregarDados();
      toast.success(kind === "abertura" ? "Base inicial da semana registrada." : "Fechamento semanal salvo no histórico.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o registro semanal.");
    } finally {
      setSalvando(false);
    }
  };

  useEffect(() => {
    if (!carregando && materiais.length && !snapshotAbertura && !salvando) {
      void gravarSnapshot("abertura");
    }
    // O primeiro acesso da semana congela a fila inicial para medir o avanço real.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, materiais.length, snapshotAbertura?.id]);

  const inicioPendentes = snapshotAbertura?.pendingSkus ?? [];
  const enderecadosDaFilaInicial = inicioPendentes.filter((sku) => {
    const material = materiais.find((m) => m.sku === sku);
    return material && (material.estoque ?? 0) > 0 && enderecadosAgora.has(sku);
  }).length;
  const foraDoEscopo = inicioPendentes.filter((sku) => {
    const material = materiais.find((m) => m.sku === sku);
    return !material || (material.estoque ?? 0) <= 0;
  }).length;
  const percentualSemana = inicioPendentes.length ? (enderecadosDaFilaInicial / inicioPendentes.length) * 100 : 0;
  const novasPendencias = pendentesAgora.filter((m) => !inicioPendentes.includes(m.sku)).length;

  const eventosDaSemana = registros.filter((r) => {
    const t = new Date(r.created_at).getTime();
    return t >= semana.getTime() && t < new Date(semanaFim.getFullYear(), semanaFim.getMonth(), semanaFim.getDate() + 1).getTime();
  });
  const novosEnderecamentos = eventosDaSemana.filter((r) =>
    r.tipo === "enderecamento" && (r.acao === "Endereçamento" || r.acao === "Endereçamento em massa"),
  );
  const relocacoes = eventosDaSemana.filter((r) => r.tipo === "enderecamento" && /RELOCAÇÃO/i.test(r.acao));
  const usuarios = new Map<string, number>();
  for (const r of novosEnderecamentos) {
    const nome = r.usuario_nome || "Usuário não identificado";
    usuarios.set(nome, (usuarios.get(nome) ?? 0) + 1);
  }

  const grafico = useMemo(() => {
    const saida: { semana: string; enderecados: number; pendentes: number | null; percentual: number | null }[] = [];
    for (let i = 7; i >= 0; i--) {
      const d = new Date(semana);
      d.setDate(d.getDate() - i * 7);
      const key = chaveSemana(d);
      const inicio = snapshots.find((s) => s.weekKey === key && s.kind === "abertura");
      const fechamento = snapshots.find((s) => s.weekKey === key && s.kind === "fechamento");
      const limite = fimSemana(d);
      const eventos = registros.filter((r) => {
        const t = new Date(r.created_at).getTime();
        return r.tipo === "enderecamento" && (r.acao === "Endereçamento" || r.acao === "Endereçamento em massa")
          && t >= d.getTime() && t < new Date(limite.getFullYear(), limite.getMonth(), limite.getDate() + 1).getTime();
      }).length;
      const feitos = inicio ? inicio.pendingSkus.length - (fechamento?.pendingSkus.length ?? inicio.pendingSkus.length) : null;
      const perc = inicio && fechamento && inicio.pendingSkus.length
        ? Math.max(0, (feitos! / inicio.pendingSkus.length) * 100) : null;
      saida.push({ semana: dataCurta(d), enderecados: eventos, pendentes: fechamento?.pendingSkus.length ?? null, percentual: perc });
    }
    return saida;
  }, [semana, snapshots, registros]);

  const topUsuarios = [...usuarios.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const formatPeriodo = `${dataCurta(semana)} a ${dataCurta(semanaFim)}`;

  return (
    <AppShell title="Acompanhamento semanal">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><CalendarDays className="size-5" /></span>
          <div><p className="text-xs font-semibold uppercase tracking-wider text-primary">Semana atual · segunda a domingo</p><h2 className="mt-1 text-lg font-bold">{formatPeriodo}</h2><p className="text-xs text-muted-foreground">Acompanhamento da fila que estava pendente no início da semana.</p></div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void carregarDados()} disabled={carregando}><RefreshCw className={`mr-2 size-4 ${carregando ? "animate-spin" : ""}`} /> Atualizar</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Indicador icone={Target} titulo="Fila inicial" valor={fmt(inicioPendentes.length)} nota="Produtos pendentes na abertura" />
        <Indicador icone={CheckCircle2} titulo="Endereçados na semana" valor={fmt(enderecadosDaFilaInicial)} nota="Concluídos da fila inicial" />
        <Indicador icone={Clock3} titulo="Ainda pendentes" valor={fmt(pendentesAgora.length)} nota={`${fmt(novasPendencias)} novas pendências surgiram`} />
        <Indicador icone={TrendingUp} titulo="Conclusão semanal" valor={fmtPct(percentualSemana)} nota={snapshotAbertura ? "Sobre a fila inicial da semana" : "Aguardando base inicial"} />
      </div>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Progresso da semana</h3><p className="mt-1 text-xs text-muted-foreground">Percentual da fila que estava pendente na segunda-feira e já recebeu endereço.</p></div><strong className="font-mono text-2xl text-primary">{fmtPct(percentualSemana)}</strong></div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, percentualSemana))}%` }} /></div>
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground"><span>{fmt(enderecadosDaFilaInicial)} concluídos de {fmt(inicioPendentes.length)}</span><span>{fmt(foraDoEscopo)} saíram do escopo por baixa/remoção de estoque</span></div>
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3"><div><h3 className="font-semibold">Evolução das últimas 8 semanas</h3><p className="text-xs text-muted-foreground">Acompanhe os novos endereçamentos e, nas semanas fechadas, o volume de pendências que restou.</p></div><Activity className="size-5 text-primary" /></div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={grafico} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <defs><linearGradient id="weeklyAddressFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} /><stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="semana" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Area type="monotone" dataKey="enderecados" name="Novos endereçamentos" stroke="hsl(var(--primary))" fill="url(#weeklyAddressFill)" strokeWidth={2.5} />
              <Area type="monotone" dataKey="pendentes" name="Pendentes no fechamento" stroke="hsl(var(--destructive))" fill="none" strokeWidth={2} connectNulls={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[10px] text-muted-foreground">Semanas anteriores ao início deste acompanhamento podem ter dados de movimentação, mas não possuem fotografia histórica da fila pendente.</p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h3 className="font-semibold">Atividade da semana</h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Novos endereçamentos</p><p className="mt-1 text-2xl font-bold">{fmt(novosEnderecamentos.length)}</p></div>
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Relocações</p><p className="mt-1 text-2xl font-bold">{fmt(relocacoes.length)}</p></div>
          </div>
          <div className="mt-4 space-y-2">
            {topUsuarios.length ? topUsuarios.map(([nome, total]) => <div key={nome} className="flex items-center justify-between gap-3 text-sm"><span className="truncate">{nome}</span><strong>{fmt(total)}</strong></div>) : <p className="text-xs text-muted-foreground">Ainda não há endereçamentos registrados nesta semana.</p>}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h3 className="font-semibold">Fechamento semanal</h3>
          <p className="mt-1 text-xs text-muted-foreground">Registre a fotografia final para preservar os números desta semana e permitir comparações futuras.</p>
          <div className="mt-4 rounded-xl border border-border p-3">
            <p className="text-xs text-muted-foreground">Pendentes no momento do fechamento</p><p className="mt-1 text-2xl font-bold">{fmt(pendentesAgora.length)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Em estoque: {fmt(materiaisEmEstoque.length)} · Endereçados: {fmt(materiaisEmEstoque.length - pendentesAgora.length)}</p>
          </div>
          <Button className="mt-4 w-full" disabled={salvando || carregando || !snapshotAbertura || !!snapshotFechamento} onClick={() => void gravarSnapshot("fechamento")}>
            <CheckCircle2 className="mr-2 size-4" /> {salvando ? "Salvando..." : snapshotFechamento ? "Semana fechada e salva" : "Registrar fechamento da semana"}
          </Button>
          {snapshotFechamento && <p className="mt-2 text-xs text-emerald-600">Fechamento salvo em {new Date(snapshotFechamento.created_at).toLocaleString("pt-BR")}.</p>}
        </section>
      </div>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Pendências atuais de endereçamento</h3><p className="text-xs text-muted-foreground">Produtos com estoque positivo que ainda não possuem endereço no mapa oficial.</p></div><span className="rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-bold text-destructive">{fmt(pendentesAgora.length)}</span></div>
        <div className="mt-3 max-h-[360px] overflow-auto">
          {pendentesAgora.length ? <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-card text-muted-foreground"><tr><th className="py-2">SKU</th><th className="py-2">Descrição</th><th className="py-2 text-right">Estoque</th></tr></thead><tbody>{pendentesAgora.slice(0, 250).map((m) => <tr key={m.sku} className="border-t border-border/70"><td className="py-2 font-mono font-semibold">{m.sku}</td><td className="py-2 pr-2">{m.descricao || "—"}</td><td className="py-2 text-right tabular-nums">{fmt(m.estoque ?? 0)}</td></tr>)}</tbody></table> : <p className="py-8 text-center text-sm text-muted-foreground">Nenhum produto pendente de endereço.</p>}
        </div>
        {pendentesAgora.length > 250 && <p className="mt-2 text-[10px] text-muted-foreground">Exibindo os primeiros 250 itens de {fmt(pendentesAgora.length)} pendências.</p>}
      </section>
    </AppShell>
  );
}

function Indicador({ icone: Icon, titulo, valor, nota }: { icone: typeof Target; titulo: string; valor: string; nota: string }) {
  return <section className="rounded-2xl border border-border bg-card p-4 shadow-sm"><div className="flex items-center gap-2 text-muted-foreground"><Icon className="size-4 text-primary" /><span className="text-[10px] font-bold uppercase tracking-wider">{titulo}</span></div><p className="mt-3 text-2xl font-bold tracking-tight">{valor}</p><p className="mt-1 text-[11px] text-muted-foreground">{nota}</p></section>;
}
