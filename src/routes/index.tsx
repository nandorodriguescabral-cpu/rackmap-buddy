import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Package,
  TriangleAlert,
  CalendarClock,
  Info,
  ClipboardCheck,
  FileSpreadsheet,
  CheckCircle2, ArrowLeftRight, Boxes, History,
} from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { historicoImportacoes, type RegistroImportacao } from "@/lib/materiais";
import { indicadoresProdutos } from "@/lib/indicadores";
import { carregarCaixas, resumoCaixas, estadoValidade, rotuloValidade, estaRetirada, type EspacoCaixa } from "@/lib/caixas";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { painel?: string } =>
    search["painel"] == null ? {} : { painel: String(search["painel"]) },
  beforeLoad: ({ search }) => {
    if (search.painel !== "1") throw redirect({ to: "/pesquisa" });
  },
  head: () => ({
    meta: [
      { title: "Painel — VD ROCCO | Endereçamento de estoque" },
      {
        name: "description",
        content:
          "Painel operacional com produtos em estoque, pendências de endereçamento, validade e sincronização.",
      },
      { property: "og:title", content: "VD ROCCO — Painel de endereçamento" },
      {
        property: "og:description",
        content: "Indicadores reais de ocupação por rua, alertas e exportação da planilha original.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Painel,
});

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const fmt = (n: number) => n.toLocaleString("pt-BR");
const fmtPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;

type RegistroRotina = { created_at: string; usuario_nome: string } | null;
type MovimentoDashboard = { id: string; tipo: string; acao: string; sku: string | null; de_valor: string | null; para_valor: string | null; usuario_nome: string | null; detalhes: Record<string, unknown> | null; created_at: string };

const inicioDoDia = (data: Date) =>
  new Date(data.getFullYear(), data.getMonth(), data.getDate()).getTime();

const ocorreuHoje = (registro: RegistroRotina) =>
  !!registro && inicioDoDia(new Date(registro.created_at)) === inicioDoDia(new Date());

const dataHoraRotina = (registro: RegistroRotina) =>
  registro
    ? new Date(registro.created_at).toLocaleString("pt-BR", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : "Ainda não registrada";

function Painel() {
  const perfil = useAuth((s) => s.perfil);
  const navigate = useNavigate();
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const posicoes = useApp((s) => s.posicoes);
  const produtos = useApp((s) => s.produtos);
  const materiais = useApp((s) => s.materiais);
  const sincronizando = useApp((s) => s.sincronizando);
  const pendentes = useApp((s) => s.pendentes);
  const ultimaSync = useApp((s) => s.ultimaSync);
  const sincronizarDaNuvem = useApp((s) => s.sincronizarDaNuvem);
  const recarregarMateriais = useApp((s) => s.recarregarMateriais);
  const [atualizando, setAtualizando] = useState(false);
  const [importacoes, setImportacoes] = useState<RegistroImportacao[]>([]);
  const [espacosCaixa, setEspacosCaixa] = useState<EspacoCaixa[]>([]);
  const [movimentacoes, setMovimentacoes] = useState<MovimentoDashboard[]>([]);
  const [carregandoGerencial, setCarregandoGerencial] = useState(true);
  /** Resumo das Caixas Fechadas: ocupação e validade. */
  const [caixas, setCaixas] = useState({ total: 0, ocupados: 0, vencidos: 0, criticos: 0, atencao: 0 });
  const [rotinas, setRotinas] = useState<{
    exportacao: RegistroRotina;
    entrega: RegistroRotina;
    conferenciaCaixas: RegistroRotina;
    auditoriaGeral: RegistroRotina;
  }>({ exportacao: null, entrega: null, conferenciaCaixas: null, auditoriaGeral: null });
  const [carregandoRotinas, setCarregandoRotinas] = useState(true);
  const [salvandoRotina, setSalvandoRotina] = useState<string | null>(null);

  const carregarRotinas = useCallback(async () => {
    try {
      const buscarUltimo = async (tipo: string, acao: string) => {
        const { data, error } = await supabase
          .from("historico")
          .select("created_at, usuario_nome")
          .eq("tipo", tipo)
          .eq("acao", acao)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        return (data as RegistroRotina) ?? null;
      };
      const [exportacao, entrega, conferenciaCaixas, auditoriaGeral] = await Promise.all([
        buscarUltimo("exportacao", "Exportação da planilha de Caixas Fechadas"),
        buscarUltimo("administracao", "Entrega diária da planilha de Caixas Fechadas à gerente"),
        buscarUltimo("administracao", "Conferência diária de Caixas Fechadas"),
        buscarUltimo("administracao", "Auditoria geral de endereçamento concluída"),
      ]);
      setRotinas({ exportacao, entrega, conferenciaCaixas, auditoriaGeral });
    } catch (erro) {
      console.warn("[rotinas do dashboard]", erro);
    } finally {
      setCarregandoRotinas(false);
    }
  }, []);

  useEffect(() => {
    void carregarRotinas();
    window.addEventListener("focus", carregarRotinas);
    return () => window.removeEventListener("focus", carregarRotinas);
  }, [carregarRotinas]);

  const registrarConclusaoRotina = async (acao: string, mensagem: string) => {
    const { usuario, perfil: perfilAtual } = useAuth.getState();
    if (!usuario) {
      toast.error("Entre novamente para registrar a atividade.");
      return;
    }
    setSalvandoRotina(acao);
    try {
      const { error } = await supabase.from("historico").insert({
        user_id: usuario.id,
        usuario_nome: perfilAtual?.nome || perfilAtual?.email || usuario.email || "",
        tipo: "administracao",
        acao,
        detalhes: { origem: "dashboard", rotina: acao },
      });
      if (error) throw error;
      await carregarRotinas();
      toast.success(mensagem);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível registrar a atividade.");
    } finally {
      setSalvandoRotina(null);
    }
  };

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const carregarDadosGerenciais = useCallback(async () => {
    setCarregandoGerencial(true);
    try {
      const [historico, caixasCarregadas, imports] = await Promise.all([
        supabase.from("historico").select("id,tipo,acao,sku,de_valor,para_valor,usuario_nome,detalhes,created_at").order("created_at", { ascending: false }).limit(250),
        carregarCaixas(),
        historicoImportacoes(),
      ]);
      if (historico.error) throw historico.error;
      setMovimentacoes((historico.data ?? []) as unknown as MovimentoDashboard[]);
      setEspacosCaixa(caixasCarregadas);
      setCaixas(resumoCaixas(caixasCarregadas));
      setImportacoes(imports);
    } catch (erro) {
      console.warn("[dados gerenciais do dashboard]", erro);
    } finally {
      setCarregandoGerencial(false);
    }
  }, []);

  useEffect(() => {
    void carregarDadosGerenciais();
    window.addEventListener("focus", carregarDadosGerenciais);
    return () => window.removeEventListener("focus", carregarDadosGerenciais);
  }, [carregarDadosGerenciais, ultimaSync]);

  const s = useMemo(
    () => indicadoresProdutos(materiais, posicoes, produtos),
    [posicoes, produtos, materiais],
  );

  // Indicadores de estoque usam a Base Geral atual e os endereços oficiais.
  // O histórico de movimentações não pode excluir SKUs da contagem de pendências.
  const pendentesOperacionais = s.emEstoqueSemEndereco;
  const totalAcompanhado = s.emEstoque;
  const percentualAcompanhado = s.percEnderecamento;

  const alertas = useMemo(() => {
    const out: { tom: "erro" | "atencao" | "info"; titulo: string; detalhe: string }[] = [];
    // Somente produtos COM estoque geram pendência de endereçamento.
    if (pendentesOperacionais > 0)
      out.push({
        tom: "erro",
        titulo: `${fmt(pendentesOperacionais)} produtos em estoque sem endereço.`,
        detalhe: `${fmtPct(pct(pendentesOperacionais, Math.max(totalAcompanhado, 1)))} dos produtos acompanhados para endereçamento`,
      });
    if (pendentes > 0)
      out.push({
        tom: "atencao",
        titulo: `${pendentes} alteração(ões) aguardando envio.`,
        detalhe: "Serão sincronizadas quando a conexão voltar",
      });
    if (caixas.vencidos > 0)
      out.push({
        tom: "erro",
        titulo: `${fmt(caixas.vencidos)} caixa(s) fechada(s) com validade vencida.`,
        detalhe: "Confira em Caixas Fechadas → controle de validade",
      });
    if (caixas.criticos > 0)
      out.push({
        tom: "atencao",
        titulo: `${fmt(caixas.criticos)} caixa(s) vencem em até 3 meses.`,
        detalhe: "Priorize a saída desses produtos",
      });
    const erroImport = importacoes.find((i) => i.erros > 0);
    if (erroImport)
      out.push({
        tom: "erro",
        titulo: `Importação com ${erroImport.erros} erro(s).`,
        detalhe: erroImport.nome_arquivo,
      });
    return out;
  }, [s, pendentesOperacionais, totalAcompanhado, pendentes, importacoes, caixas]);

  const primeiroNome = (perfil?.nome || perfil?.email || "").split(/[\s@]/)[0];

  return (
    <AppShell title="Painel">

      <div className="vd-dashboard-hero flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="vd-dashboard-welcome"><span className="vd-dashboard-eyebrow">VISÃO GERAL · OPERAÇÃO</span><h2 className="text-[25px] font-semibold tracking-[-0.04em] text-white sm:text-[32px]">
            Olá{primeiroNome ? `, ${primeiroNome}` : ""}!
          </h2>
          <p className="mt-1 text-sm text-white/65">Central gerencial de estoque, endereçamento, caixas, validade e movimentações.</p></div>
        </div>
        <div className="vd-dashboard-actions flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={atualizando || sincronizando}
          onClick={async () => {
            setAtualizando(true);
            try {
              await Promise.all([sincronizarDaNuvem(), recarregarMateriais(), carregarDadosGerenciais()]);
              toast.success("Indicadores atualizados com o banco central");
            } finally {
              setAtualizando(false);
            }
          }}
        >
          {atualizando ? "Atualizando…" : "Atualizar dados"}
        </Button>
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span
            className={
              pendentes > 0
                ? "size-1.5 rounded-full bg-warning"
                : ultimaSync
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-muted-foreground/50"
            }
          />
          {sincronizando
            ? "Sincronizando com o banco central…"
            : pendentes > 0
              ? `${pendentes} alteração(ões) aguardando envio`
              : ultimaSync
                ? "Sincronizado com o banco central"
                : "Somente neste dispositivo"}
        </p>
        </div>
      </div>

      <div className="vd-dashboard-overview">
      <div className="vd-kpi-grid grid grid-cols-2 gap-3 lg:gap-4 xl:grid-cols-4">
        <Kpi
          icone={Package}
          tom="primary"
          valor={s.emEstoque}
          rotulo="Produtos em Estoque"
          nota="SKUs com quantidade maior que zero"
        />
        <Kpi
          icone={TriangleAlert}
          tom="destructive"
          valor={pendentesOperacionais}
          rotulo="Pendentes de Endereço"
          nota="Produtos com estoque sem posição"
        />
        <Kpi
          icone={Package}
          tom="success"
          valor={caixas.ocupados}
          rotulo="Caixas Fechadas Ocupadas"
          nota="Posições com caixas armazenadas na planilha online"
        />
        <Kpi
          icone={CalendarClock}
          tom={caixas.vencidos + caixas.criticos > 0 ? "destructive" : "success"}
          valor={caixas.vencidos + caixas.criticos}
          rotulo="Validade Crítica"
          nota={`${fmt(caixas.vencidos)} vencidas • ${fmt(caixas.criticos)} em até 3 meses`}
        />
      </div>

      <section className="vd-progress-panel rounded-2xl border border-border/80 bg-card p-5 shadow-[0_12px_36px_rgba(15,35,65,0.045)] sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Acompanhamento do estoque</p>
            <h3 className="mt-1 text-base font-semibold tracking-tight">Endereçamento dos produtos em estoque</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {fmt(s.emEstoqueEnderecados)} de {fmt(totalAcompanhado)} produtos acompanhados já possuem endereço.
            </p>
          </div>
          <p className="font-mono text-2xl font-bold tracking-tight text-primary sm:text-3xl">{fmtPct(percentualAcompanhado)}</p>
        </div>
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Percentual de produtos em estoque endereçados" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, percentualAcompanhado))}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, percentualAcompanhado))}%` }} />
        </div>
      </section>

      </div>

      <DashboardGerencial materiais={materiais} espacosCaixa={espacosCaixa} movimentacoes={movimentacoes} importacoes={importacoes} carregando={carregandoGerencial} fmt={fmt} />

      <div className="mt-4">
        <Painelzinho titulo="Rotinas e auditorias">
          <div className="space-y-3">
            <RotinaLinha
              icone={FileSpreadsheet}
              titulo="Exportar e entregar Caixas Fechadas"
              status={
                ocorreuHoje(rotinas.entrega)
                  ? "Entrega concluída hoje"
                  : ocorreuHoje(rotinas.exportacao)
                    ? "Planilha exportada · entrega pendente"
                    : "Exportação e entrega pendentes hoje"
              }
              detalhe={"Última exportação: " + dataHoraRotina(rotinas.exportacao)}
              concluida={ocorreuHoje(rotinas.entrega)}
              carregando={carregandoRotinas}
              acoes={
                <>
                  <Button size="sm" variant="outline" onClick={() => navigate({ to: "/exportacoes" })}>
                    Exportar planilha
                  </Button>
                  <Button
                    size="sm"
                    disabled={carregandoRotinas || !ocorreuHoje(rotinas.exportacao) || ocorreuHoje(rotinas.entrega) || salvandoRotina !== null}
                    onClick={() => void registrarConclusaoRotina(
                      "Entrega diária da planilha de Caixas Fechadas à gerente",
                      "Entrega diária registrada.",
                    )}
                  >
                    {salvandoRotina === "Entrega diária da planilha de Caixas Fechadas à gerente" ? "Registrando…" : "Marcar como entregue"}
                  </Button>
                </>
              }
            />

            <RotinaLinha
              icone={ClipboardCheck}
              titulo="Conferência e atualização de Caixas Fechadas"
              status={ocorreuHoje(rotinas.conferenciaCaixas) ? "Conferência realizada hoje" : "Pendente hoje"}
              detalhe={"Última conferência: " + dataHoraRotina(rotinas.conferenciaCaixas)}
              concluida={ocorreuHoje(rotinas.conferenciaCaixas)}
              carregando={carregandoRotinas}
              acoes={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={carregandoRotinas || ocorreuHoje(rotinas.conferenciaCaixas) || salvandoRotina !== null}
                  onClick={() => void registrarConclusaoRotina(
                    "Conferência diária de Caixas Fechadas",
                    "Conferência diária registrada.",
                  )}
                >
                  {salvandoRotina === "Conferência diária de Caixas Fechadas" ? "Registrando…" : "Registrar conferência"}
                </Button>
              }
            />

            {(() => {
              const diasDesde = rotinas.auditoriaGeral
                ? Math.floor((inicioDoDia(new Date()) - inicioDoDia(new Date(rotinas.auditoriaGeral.created_at))) / 86400000)
                : null;
              const vencida = diasDesde === null || diasDesde >= 14;
              const proxima = rotinas.auditoriaGeral
                ? new Date(new Date(rotinas.auditoriaGeral.created_at).getTime() + 14 * 86400000)
                : null;
              const prazo = diasDesde === null
                ? "Primeira auditoria geral pendente"
                : vencida
                  ? "Vencida" + (diasDesde > 14 ? " há " + (diasDesde - 14) + " dia(s)" : "")
                  : "Próxima auditoria em " + (14 - diasDesde) + " dia(s)";
              return (
                <RotinaLinha
                  icone={CalendarClock}
                  titulo="Auditoria geral de endereçamento"
                  status={prazo}
                  detalhe={rotinas.auditoriaGeral
                    ? "Última conclusão: " + dataHoraRotina(rotinas.auditoriaGeral) + " · Próxima: " + proxima!.toLocaleDateString("pt-BR")
                    : "Periodicidade: a cada 14 dias · revisar todas as ruas do mapa"}
                  concluida={!vencida}
                  carregando={carregandoRotinas}
                  acoes={
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={carregandoRotinas || salvandoRotina !== null}
                      onClick={() => void registrarConclusaoRotina(
                        "Auditoria geral de endereçamento concluída",
                        "Auditoria geral registrada. Próximo ciclo em 14 dias.",
                      )}
                    >
                      {salvandoRotina === "Auditoria geral de endereçamento concluída" ? "Registrando…" : "Registrar conclusão"}
                    </Button>
                  }
                />
              );
            })()}
          </div>
        </Painelzinho>
      </div>

      <div className="mt-4">
        <Painelzinho titulo="Alertas">
          {alertas.length ? (
            <ul className="space-y-2">
              {alertas.map((a) => (
                <li key={a.titulo} className="flex items-start gap-3 rounded-lg border border-border/70 p-2.5">
                  <span
                    className={
                      a.tom === "erro"
                        ? "mt-0.5 text-destructive"
                        : a.tom === "atencao"
                          ? "mt-0.5 text-warning"
                          : "mt-0.5 text-primary"
                    }
                  >
                    {a.tom === "info" ? <Info className="size-4" /> : <TriangleAlert className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <p className="text-sm font-medium">{a.titulo}</p>
                    <p className="truncate text-xs text-muted-foreground">{a.detalhe}</p>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum alerta no momento.</p>
          )}
        </Painelzinho>

      </div>

    </AppShell>
  );
}


type DashboardGerencialProps = {
  materiais: { sku: string; descricao: string; unidades_por_caixa?: number | null }[];
  espacosCaixa: EspacoCaixa[];
  movimentacoes: MovimentoDashboard[];
  importacoes: RegistroImportacao[];
  carregando: boolean;
  fmt: (n: number) => string;
};

const CORES_VALIDADE = ["#ef4444", "#f97316", "#eab308", "#10b981", "#94a3b8"];

function DashboardGerencial({ materiais, espacosCaixa, movimentacoes, importacoes, carregando, fmt }: DashboardGerencialProps) {
  const navigate = useNavigate();
  const abrirHistorico = () => navigate({ to: "/historico" });
  const abrirCaixas = () => navigate({ to: "/caixas-fechadas" });
  const abrirCaixasPorSku = (sku: string) => navigate({ to: "/caixas-fechadas", search: { sku } });
  const abrirImportacoes = () => navigate({ to: "/importacoes" });
  const abrirPesquisa = (sku: string) => navigate({ to: "/pesquisa", search: { q: sku } });
  const caixasAtuais = useMemo(() => espacosCaixa.filter((e) => e.sku?.trim() && !estaRetirada(e.status)), [espacosCaixa]);
  const validade = useMemo(() => {
    const v = { vencido: 0, critico: 0, atencao: 0, ok: 0, semData: 0 };
    caixasAtuais.forEach((e) => { const estado = estadoValidade(e.validade); if (estado) v[estado]++; else v.semData++; });
    return [
      { name: "Vencidas", value: v.vencido }, { name: "Até 3 meses", value: v.critico },
      { name: "Até 6 meses", value: v.atencao }, { name: "No prazo", value: v.ok }, { name: "Sem validade", value: v.semData },
    ];
  }, [caixasAtuais]);
  const produtos = useMemo(() => {
    const mapa = new Map<string, { sku: string; descricao: string; validade: string | null; caixas: number; unPorCaixa: number | null }>();
    for (const e of caixasAtuais) {
      const chave = e.sku + "|" + (e.validade ?? "");
      const material = materiais.find((m) => m.sku === e.sku);
      const item = mapa.get(chave) ?? { sku: e.sku, descricao: e.descricao || material?.descricao || "", validade: e.validade, caixas: 0, unPorCaixa: material?.unidades_por_caixa ?? null };
      item.caixas++; mapa.set(chave, item);
    }
    return [...mapa.values()].sort((a,b) => a.sku.localeCompare(b.sku) || (a.validade ?? "9999").localeCompare(b.validade ?? "9999"));
  }, [caixasAtuais, materiais]);
  const topProdutos = useMemo(() => {
    const m = new Map<string, number>();
    caixasAtuais.forEach((e) => m.set(e.sku, (m.get(e.sku) ?? 0) + 1));
    return [...m.entries()].map(([sku, caixas]) => ({ sku, caixas })).sort((a,b) => b.caixas-a.caixas).slice(0,10);
  }, [caixasAtuais]);
  const movimentosDia = useMemo(() => {
    const dias = Array.from({length:14},(_,i) => { const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-(13-i)); return { chave:d.toISOString().slice(0,10), dia:d.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"}), Endereçamentos:0, Relocações:0, Retiradas:0 }; });
    const mapa = new Map(dias.map(d=>[d.chave,d]));
    for (const r of movimentacoes) {
      const dia=mapa.get(new Date(r.created_at).toISOString().slice(0,10)); if(!dia) continue;
      const a=(r.acao||"").toLowerCase();
      const retirada=a.includes("retirada")||a.includes("remoção")||a.includes("remocao")||r.tipo==="remocao";
      const origem=r.de_valor||"", destino=r.para_valor||"";
      const relocacao=!retirada && origem && destino && origem!==destino && !origem.toLowerCase().includes("sem endereço") && !destino.toLowerCase().includes("sem endereço");
      if(retirada) dia.Retiradas++; else if(relocacao) dia.Relocações++; else if(["enderecamento","reversao","porta_palete"].includes(r.tipo)) dia.Endereçamentos++;
    }
    return dias;
  },[movimentacoes]);
  const retiradas = useMemo(() => movimentacoes.filter(r => { const a=(r.acao||"").toLowerCase(); return a.includes("retirada")||a.includes("remoção")||a.includes("remocao")||r.tipo==="remocao"; }),[movimentacoes]);
  const porColaborador = useMemo(() => {
    const m=new Map<string,number>();
    retiradas.forEach(r=>{ const p=String(r.detalhes?.["responsavelAlteracao"]||r.usuario_nome||"Não identificado"); m.set(p,(m.get(p)||0)+1); });
    return [...m.entries()].map(([colaborador,retiradas])=>({colaborador,retiradas})).sort((a,b)=>b.retiradas-a.retiradas).slice(0,8);
  },[retiradas]);
  const importsDia = useMemo(() => {
    const m=new Map<string,{dia:string;registros:number}>();
    importacoes.filter(i=>i.tipo_base==="base_geral").forEach(i=>{const d=new Date(i.created_at),k=d.toISOString().slice(0,10),x=m.get(k)||{dia:d.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"}),registros:0};x.registros+=i.validos;m.set(k,x);});
    return [...m.values()].slice(-10);
  },[importacoes]);
  const totalUnidades = produtos.reduce((n,p)=>n+p.caixas*(p.unPorCaixa??0),0);
  const hora = (d:string) => new Date(d).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  return <div className="vd-dashboard-gerencial mt-6 space-y-4">
    <div className="vd-dashboard-section-heading flex items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Visão gerencial</p><h3 className="text-lg font-bold">Indicadores detalhados da operação</h3><p className="text-xs text-muted-foreground">Dados atuais e eventos registrados no sistema.</p></div>{carregando&&<span className="text-xs text-muted-foreground">Atualizando…</span>}</div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi icone={ArrowLeftRight} tom="primary" valor={movimentacoes.length} rotulo="Eventos no histórico" nota="Até 250 registros recentes" onClick={abrirHistorico}/>
      <Kpi icone={Boxes} tom="success" valor={caixasAtuais.length} rotulo="Caixas ocupadas" nota="Posições atualmente com produto" onClick={abrirCaixas}/>
      <Kpi icone={Package} tom="accent" valor={totalUnidades} rotulo="Unidades em caixas" nota="Calculado com unidades por caixa cadastradas" onClick={abrirCaixas}/>
      <Kpi icone={History} tom="warning" valor={importacoes.filter(i=>i.tipo_base==="base_geral").length} rotulo="Importações da Base Geral" nota="Registros recentes disponíveis" onClick={abrirImportacoes}/>
    </div>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Painelzinho titulo="Movimentação e evolução do endereçamento" onClick={abrirHistorico}><p className="mb-3 text-xs text-muted-foreground">Endereçamentos, relocações e retiradas — últimos 14 dias.</p><div className="h-[270px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={movimentosDia}><defs><linearGradient id="endArea" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563eb" stopOpacity={.3}/><stop offset="95%" stopColor="#2563eb" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/><XAxis dataKey="dia" tick={{fontSize:10}}/><YAxis allowDecimals={false} tick={{fontSize:10}}/><Tooltip/><Legend wrapperStyle={{fontSize:11}}/><Area type="monotone" dataKey="Endereçamentos" stroke="#2563eb" fill="url(#endArea)"/><Area type="monotone" dataKey="Relocações" stroke="#0d9488" fill="#0d9488" fillOpacity={.12}/><Area type="monotone" dataKey="Retiradas" stroke="#f97316" fill="#f97316" fillOpacity={.1}/></AreaChart></ResponsiveContainer></div></Painelzinho>
      <Painelzinho titulo="Validade das caixas" onClick={abrirCaixas}><p className="mb-2 text-xs text-muted-foreground">Distribuição das caixas ocupadas por situação de validade.</p><div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2"><div className="h-[230px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={validade} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={3} cursor="pointer" onClick={abrirCaixas}>{validade.map((v,i)=><Cell key={v.name} fill={CORES_VALIDADE[i]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div><div className="space-y-3">{validade.map((v,i)=><div key={v.name} className="flex justify-between gap-2 text-xs"><span className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{background:CORES_VALIDADE[i]}}/>{v.name}</span><b>{fmt(v.value)}</b></div>)}<p className="border-t border-border pt-2 text-[11px] text-muted-foreground">{fmt(caixasAtuais.length)} caixas analisadas.</p></div></div></Painelzinho>
    </div>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Painelzinho titulo="Quantidade de caixas por produto" onClick={abrirCaixas}><p className="mb-2 text-xs text-muted-foreground">10 produtos com maior quantidade de caixas.</p><div className="h-[280px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={topProdutos} layout="vertical" margin={{left:5,right:12}}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)"/><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="sku" width={62} tick={{fontSize:10}}/><Tooltip/><Bar dataKey="caixas" name="Caixas" fill="#2563eb" radius={[0,6,6,0]} cursor="pointer" onClick={(data: { payload?: { sku?: string } }) => data?.payload?.sku && abrirCaixasPorSku(data.payload.sku)}/></BarChart></ResponsiveContainer></div></Painelzinho>
      <Painelzinho titulo="Retiradas por colaborador" onClick={abrirHistorico}><p className="mb-2 text-xs text-muted-foreground">Eventos de retirada identificados por responsável.</p><div className="h-[280px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={porColaborador} margin={{left:-15,bottom:25}}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/><XAxis dataKey="colaborador" tick={{fontSize:9}} angle={-18} textAnchor="end"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="retiradas" name="Retiradas" fill="#f97316" radius={[5,5,0,0]} cursor="pointer" onClick={abrirHistorico}/></BarChart></ResponsiveContainer></div></Painelzinho>
    </div>
    <Painelzinho titulo="Caixas por produto, validade e quantidade" onClick={abrirCaixas}><p className="mb-3 text-xs text-muted-foreground">Uma linha por produto e validade, com a quantidade de unidades calculada pelo cadastro por caixa.</p><div className="max-h-[400px] overflow-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead className="sticky top-0 bg-muted text-[10px] uppercase text-muted-foreground"><tr><th className="p-2">SKU / Produto</th><th className="p-2">Validade</th><th className="p-2 text-right">Caixas</th><th className="p-2 text-right">Un./caixa</th><th className="p-2 text-right">Unidades totais</th></tr></thead><tbody>{produtos.map(p=><tr key={p.sku+(p.validade||"sem")} onClick={(event) => { event.stopPropagation(); abrirPesquisa(p.sku); }} className="cursor-pointer border-t border-border/70 transition-colors hover:bg-primary/[0.04]"><td className="p-2"><b className="font-mono">{p.sku}</b><span className="ml-2 text-muted-foreground">{p.descricao}</span></td><td className="p-2">{p.validade?rotuloValidade(p.validade):"Sem validade"}</td><td className="p-2 text-right font-semibold">{fmt(p.caixas)}</td><td className="p-2 text-right">{p.unPorCaixa==null?"—":fmt(p.unPorCaixa)}</td><td className="p-2 text-right">{p.unPorCaixa==null?"—":fmt(p.caixas*p.unPorCaixa)}</td></tr>)}{!produtos.length&&<tr><td colSpan={5} className="p-5 text-center text-muted-foreground">Nenhuma caixa ocupada encontrada.</td></tr>}</tbody></table></div></Painelzinho>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Painelzinho titulo="Quem retirou as caixas e quando" onClick={abrirHistorico}><div className="max-h-[350px] space-y-2 overflow-auto">{retiradas.slice(0,12).map(r=><button type="button" key={r.id} onClick={(event) => { event.stopPropagation(); abrirHistorico(); }} className="block w-full rounded-lg border border-border/70 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03]"><div className="flex justify-between gap-2"><b className="font-mono text-xs">{r.sku||"Sem SKU"}</b><span className="text-[10px] text-muted-foreground">{hora(r.created_at)}</span></div><p className="mt-1 text-xs font-semibold">{String(r.detalhes?.["responsavelAlteracao"]||r.usuario_nome||"Responsável não identificado")}</p><p className="text-[11px] text-muted-foreground">{r.acao} · {String(r.detalhes?.["endereco"]||r.de_valor||"Endereço não informado")}</p>{Number(r.detalhes?.["quantidadeUnidades"]||0)>0&&<p className="mt-1 text-[11px] text-muted-foreground">{fmt(Number(r.detalhes?.["quantidadeUnidades"]))} un. · {fmt(Number(r.detalhes?.["quantidadeCaixas"]||1))} caixa(s)</p>}</button>)}{!retiradas.length&&<p className="py-6 text-center text-xs text-muted-foreground">Nenhuma retirada identificada nos registros carregados.</p>}</div></Painelzinho>
      <Painelzinho titulo="Importações da Base Geral" onClick={abrirImportacoes}><p className="mb-2 text-xs text-muted-foreground">Volume de registros válidos por data de importação.</p><div className="h-[180px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={importsDia}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/><XAxis dataKey="dia" tick={{fontSize:10}}/><YAxis allowDecimals={false} tick={{fontSize:10}}/><Tooltip/><Bar dataKey="registros" name="Registros importados" fill="#0ea5e9" radius={[5,5,0,0]} cursor="pointer" onClick={abrirImportacoes}/></BarChart></ResponsiveContainer></div><div className="mt-3 max-h-[170px] space-y-2 overflow-auto">{importacoes.filter(i=>i.tipo_base==="base_geral").slice(0,8).map(i=><button type="button" key={i.id} onClick={(event) => { event.stopPropagation(); abrirImportacoes(); }} className="flex w-full justify-between gap-3 border-t border-border/70 pt-2 text-left text-xs transition-colors hover:bg-primary/[0.03]"><div className="min-w-0"><p className="truncate font-semibold">{i.nome_arquivo}</p><p className="text-[10px] text-muted-foreground">{fmt(i.validos)} válidos · {i.erros} erros</p></div><div className="shrink-0 text-right"><p>{hora(i.created_at)}</p><p className="text-[10px] text-muted-foreground">{i.usuario_nome||"Usuário não identificado"}</p></div></button>)}{!importacoes.some(i=>i.tipo_base==="base_geral")&&<p className="py-5 text-center text-xs text-muted-foreground">Nenhuma importação da Base Geral registrada.</p>}</div></Painelzinho>
    </div>
  </div>;
}

function RotinaLinha({
  icone: Icone,
  titulo,
  status,
  detalhe,
  concluida,
  carregando,
  acoes,
}: {
  icone: React.ComponentType<{ className?: string }>;
  titulo: string;
  status: string;
  detalhe: string;
  concluida: boolean;
  carregando: boolean;
  acoes: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary">
          <Icone className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{titulo}</p>
          <p className={`mt-0.5 text-xs font-medium ${carregando ? "text-muted-foreground" : concluida ? "text-success" : "text-warning"}`}>
            {carregando ? "Verificando prazo…" : concluida ? <><CheckCircle2 className="mr-1 inline size-3.5" />{status}</> : status}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{detalhe}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{acoes}</div>
    </div>
  );
}

function Painelzinho({
  titulo,
  className,
  children,
  onClick,
}: {
  titulo: string;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <section
      onClick={onClick}
      onKeyDown={onClick ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); } } : undefined}
      role={onClick ? "link" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `${titulo} — abrir fonte dos dados` : undefined}
      className={`vd-panel rounded-2xl border border-border/80 bg-card p-5 shadow-[0_8px_28px_rgba(15,35,65,0.035)] sm:p-6 ${onClick ? "cursor-pointer transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" : ""} ${className ?? ""}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold tracking-tight">{titulo}</h3>
        {onClick && <span className="shrink-0 text-[10px] font-semibold text-primary">Ver fonte <span aria-hidden="true">↗</span></span>}
      </div>
      {children}
    </section>
  );
}

const tons = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
  accent: "bg-accent text-accent-foreground",
} as const;

function Kpi({
  icone: Icone,
  tom,
  valor,
  rotulo,
  nota,
  progresso,
  onClick,
}: {
  icone: React.ComponentType<{ className?: string }>;
  tom: keyof typeof tons;
  valor: number;
  rotulo: string;
  nota: string;
  progresso?: number;
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} aria-label={onClick ? `${rotulo}: ${fmt(valor)}. Abrir fonte dos dados.` : undefined} className={`vd-kpi group w-full rounded-2xl border border-border/80 bg-card p-4 text-left shadow-[0_8px_26px_rgba(15,35,65,0.035)] transition-[border-color,box-shadow,transform] duration-300 sm:p-5 ${onClick ? "cursor-pointer hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_18px_38px_rgba(15,35,65,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" : "cursor-default"}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tons[tom]}`}>
          <Icone className="size-4" />
        </span>
      </div>
      <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-foreground">{fmt(valor)}</p>
      <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-muted-foreground">{nota}</p>
      {progresso !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Percentual de endereçamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, progresso))}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${Math.max(0, Math.min(100, progresso))}%` }} />
        </div>
      )}
    </button>
  );
}
