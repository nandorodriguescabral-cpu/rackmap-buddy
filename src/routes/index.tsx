import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Package,
  TriangleAlert,
  CalendarClock,
  Info,
  ClipboardCheck,
  FileSpreadsheet,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { historicoImportacoes, type RegistroImportacao } from "@/lib/materiais";
import { indicadoresProdutos } from "@/lib/indicadores";
import { itensFolhaEnderecamento, listarMovimentacoes, type Movimentacao } from "@/lib/movimentacao";
import { carregarCaixas, resumoCaixas } from "@/lib/caixas";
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
  const {
    pronto,
    carregar,
    posicoes,
    produtos,
    materiais,
    sincronizando,
    pendentes,
    ultimaSync,
    sincronizarDaNuvem,
    recarregarMateriais,
  } = useApp();
  const [atualizando, setAtualizando] = useState(false);
  const [importacoes, setImportacoes] = useState<RegistroImportacao[]>([]);
  const [movsUltimaImportacao, setMovsUltimaImportacao] = useState<Movimentacao[]>([]);
  const [carregandoMovs, setCarregandoMovs] = useState(true);
  /** Resumo das Caixas Fechadas (planilha online): ocupação e validade. */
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

  useEffect(() => {
    let ativo = true;
    const carregarUltimasMovimentacoes = async () => {
      setCarregandoMovs(true);
      try {
        const registros = await historicoImportacoes();
        if (!ativo) return;
        setImportacoes(registros);
        const ultimaBase = registros.find((registro) => registro.tipo_base === "base_geral");
        const movimentos = ultimaBase?.id
          ? await listarMovimentacoes(1000, ultimaBase.id)
          : [];
        if (ativo) setMovsUltimaImportacao(movimentos);
      } catch (erro) {
        console.warn("[pendências do dashboard]", erro);
      } finally {
        if (ativo) setCarregandoMovs(false);
      }
    };
    void carregarUltimasMovimentacoes();
    return () => { ativo = false; };
  }, []);

  // Caixas Fechadas têm indicador próprio e nunca contam como endereço oficial.
  useEffect(() => {
    void carregarCaixas().catch(() => []).then((cx) => setCaixas(resumoCaixas(cx)));
  }, [ultimaSync]);

  const s = useMemo(
    () => indicadoresProdutos(materiais, posicoes, produtos),
    [posicoes, produtos, materiais],
  );

  // O dashboard usa exatamente a mesma classificação da Folha de Endereçamento.
  // Novo SKU e Aumento no PDV ficam em grupos próprios, fora da pendência SEM ENDEREÇO.
  const pendentesOperacionais = useMemo(() => {
    const folha = itensFolhaEnderecamento(movsUltimaImportacao, posicoes, materiais);
    return folha.filter((item) => item.tipo === "SEM ENDEREÇO").length;
  }, [movsUltimaImportacao, posicoes, materiais]);
  const totalAcompanhado = s.emEstoqueEnderecados + pendentesOperacionais;
  const percentualAcompanhado = pct(s.emEstoqueEnderecados, totalAcompanhado);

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

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Olá{primeiroNome ? `, ${primeiroNome}` : ""}!
          </h2>
          <p className="text-sm text-muted-foreground">Resumo do seu estoque e endereçamento.</p>
        </div>
        <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={atualizando || sincronizando}
          onClick={async () => {
            setAtualizando(true);
            try {
              await Promise.all([sincronizarDaNuvem(), recarregarMateriais()]);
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

      <section className="mt-5 rounded-xl border border-border/80 bg-card p-4 shadow-[0_1px_3px_rgba(15,35,65,0.04)] sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Acompanhamento do estoque</p>
            <h3 className="mt-1 text-base font-semibold tracking-tight">Endereçamento dos produtos em estoque</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {fmt(s.emEstoqueEnderecados)} de {fmt(totalAcompanhado)} produtos acompanhados já possuem endereço.
            </p>
          </div>
          <p className="font-mono text-2xl font-bold tracking-tight text-primary sm:text-3xl">{carregandoMovs ? "—" : fmtPct(percentualAcompanhado)}</p>
        </div>
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Percentual de produtos em estoque endereçados" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, percentualAcompanhado))}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, percentualAcompanhado))}%` }} />
        </div>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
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
          valor={carregandoMovs ? s.emEstoqueSemEndereco : pendentesOperacionais}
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
}: {
  titulo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className ?? ""}`}>
      <h3 className="mb-3 text-sm font-semibold tracking-tight">{titulo}</h3>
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
}: {
  icone: React.ComponentType<{ className?: string }>;
  tom: keyof typeof tons;
  valor: number;
  rotulo: string;
  nota: string;
  progresso?: number;
}) {
  return (
    <div className="group rounded-xl border border-border/80 bg-card p-3 shadow-[0_1px_3px_rgba(15,35,65,0.04)] transition-[border-color,box-shadow] duration-150 hover:border-primary/25 hover:shadow-sm">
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
    </div>
  );
}
