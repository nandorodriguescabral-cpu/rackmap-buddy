import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { liberarAudio } from "@/lib/sons";
import { useApp } from "@/lib/store";
import {
  agruparCaixas,
  carregarCaixas,
  enviarPendentesCaixas,
  estadoValidade,
  iniciarSyncCaixas,
  ordemNatural,
  porValidade,
  resumoCaixas,
  rotuloValidade,
  salvarEspacoCaixa,
  sincronizarPlanilhaCaixas,
  type BlocoCaixa,
  type EspacoCaixa,
  type PosicaoCaixa,
} from "@/lib/caixas";
import { gerarXlsxCaixas, nomeArquivoCaixas } from "@/lib/export-caixas";
import { listarResponsaveisCaixas, listarStatusCaixas } from "@/lib/caixas.functions";
import {
  carregarStatusPosicoesCaixas,
  ouvirStatusPosicoesCaixas,
  rotuloStatusPosicaoCaixa,
  salvarStatusPosicaoCaixa,
  type EstadoPosicaoCaixa,
  type StatusFisicoCaixa,
} from "@/lib/caixas-posicoes";

type Busca = { endereco?: string; edicao?: boolean };

export const Route = createFileRoute("/caixas-fechadas")({
  validateSearch: (search: Record<string, unknown>): Busca => ({
    ...(typeof search["endereco"] === "string" ? { endereco: search["endereco"] } : {}),
    ...(search["edicao"] === true || search["edicao"] === "true" ? { edicao: true } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Caixas Fechadas — VD ROCCO" },
      {
        name: "description",
        content:
          "Mapa visual das caixas fechadas: 6 racks, 25 posições por rack e 6 espaços por posição, com bipagem e controle de validade em tempo real.",
      },
      { property: "og:title", content: "Caixas Fechadas — VD ROCCO" },
      {
        property: "og:description",
        content: "Endereçamento e controle de validade das caixas fechadas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CaixasFechadas,
});

const CORES: Record<string, string> = {
  vencido: "border-destructive bg-destructive/15",
  critico: "border-destructive/60 bg-destructive/5",
  atencao: "border-warning bg-warning/10",
  ok: "border-success/60 bg-success/5",
};

function corEspaco(e: EspacoCaixa) {
  if (!e.sku) return "border-dashed border-border";
  if (e.status.toLowerCase().startsWith("retir")) return "border-border bg-muted";
  return CORES[estadoValidade(e.validade) ?? "ok"] ?? "border-success/60 bg-success/5";
}

function CaixasFechadas() {
  const { endereco: enderecoBuscado, edicao: edicaoBuscada } = Route.useSearch();
  const { pronto, carregar, materiais, produtos, config } = useApp();
  const [espacos, setEspacos] = useState<EspacoCaixa[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [termo, setTermo] = useState("");
  const [rackAtual, setRackAtual] = useState<string | null>(null);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  /** Dois toques: o 1º só seleciona, o 2º abre a bipagem/edição da posição. */
  const [aberta, setAberta] = useState<string | null>(null);
  const [edicao, setEdicao] = useState(false);
  const [painelValidade, setPainelValidade] = useState(false);
  const [statusPosicoes, setStatusPosicoes] = useState<Record<string, EstadoPosicaoCaixa>>({});
  const [statusOficiais, setStatusOficiais] = useState<{ disponivel: string; retirada: string } | null>(null);
  const [erroListas, setErroListas] = useState("");
  const gravacoes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    iniciarSyncCaixas();
    void carregarCaixas().then((e) => {
      setEspacos(e);
      setCarregando(false);
    });
    return () => {
      void enviarPendentesCaixas();
    };
  }, []);

  const descricoes = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);

  /**
   * Lista oficial de responsáveis — vem da própria planilha online.
   * A CONTA LOGADA NÃO DEFINE QUEM RETIROU: o nome é escolhido na retirada.
   */
  const [nomesPlanilha, setNomesPlanilha] = useState<string[]>([]);
  useEffect(() => {
    void Promise.all([listarResponsaveisCaixas(), listarStatusCaixas()])
      .then(([responsaveis, status]) => {
        setNomesPlanilha(responsaveis.nomes);
        setStatusOficiais(status);
        setErroListas("");
      })
      .catch((erro: unknown) => {
        setNomesPlanilha([]);
        setStatusOficiais(null);
        setErroListas(erro instanceof Error ? erro.message : "Não foi possível ler as listas oficiais.");
      });
  }, []);

  const nomesResponsaveis = nomesPlanilha;

  const skusValidos = useMemo(() => {
    const s = new Set<string>();
    for (const p of produtos) s.add(p.codigo);
    for (const x of materiais) s.add(x.sku);
    return s;
  }, [produtos, materiais]);
  const skuExiste = useCallback(
    (sku: string) => config.permitirCodigosNovos || skusValidos.has(sku),
    [skusValidos, config.permitirCodigosNovos],
  );

  const blocos = useMemo(() => agruparCaixas(espacos), [espacos]);
  const bloco = blocos.find((b) => b.rack === rackAtual) ?? blocos[0];
  const indice = blocos.findIndex((b) => b.rack === bloco?.rack);
  const resumo = useMemo(() => resumoCaixas(espacos), [espacos]);

  const atualizarStatusPosicoes = useCallback(async () => {
    const todas = blocos.flatMap((item) => item.posicoes);
    if (!todas.length) return;
    setStatusPosicoes(await carregarStatusPosicoesCaixas(todas));
  }, [blocos]);

  useEffect(() => {
    void atualizarStatusPosicoes();
    return ouvirStatusPosicoesCaixas(() => void atualizarStatusPosicoes());
  }, [atualizarStatusPosicoes]);

  const resumoFisico = useMemo(() => {
    const valores = Object.values(statusPosicoes);
    return {
      livres: valores.filter((item) => item.status === "livre").length,
      ocupadas: valores.filter((item) => item.status === "ocupada").length,
      cheias: valores.filter((item) => item.status === "cheia").length,
    };
  }, [statusPosicoes]);

  useEffect(() => {
    if (!enderecoBuscado || !blocos.length) return;
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === enderecoBuscado));
    if (!alvo) return;
    setRackAtual(alvo.rack);
    if (edicaoBuscada) setEdicao(true);
    setSelecionada(enderecoBuscado);
    setAberta(enderecoBuscado);
    requestAnimationFrame(() =>
      document.getElementById(`cx-${enderecoBuscado}`)?.scrollIntoView({ block: "center" }),
    );
  }, [enderecoBuscado, edicaoBuscada, blocos]);

  const aplicar = useCallback(
    (espaco: EspacoCaixa, mudanca: Partial<EspacoCaixa>, acao: string) => {
      const novo = { ...espaco, ...mudanca };
      setEspacos((lista) => lista.map((e) => (e.sheetRow === espaco.sheetRow ? novo : e)));
      gravacoes.current = gravacoes.current
        .then(() =>
          salvarEspacoCaixa(
            espaco,
            { status: novo.status, responsavel: novo.responsavel },
            { acao, de: espaco.sku || null },
          ),
        )
        .catch((e: unknown) =>
          toast.error(e instanceof Error ? e.message : "Falha ao gravar na planilha"),
        );
    },
    [],
  );

  const sincronizar = async () => {
    setSincronizando(true);
    try {
      const lista = await sincronizarPlanilhaCaixas();
      setEspacos(lista);
      toast.success(`Planilha sincronizada — ${lista.length} espaços.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao sincronizar a planilha");
    } finally {
      setSincronizando(false);
    }
  };

  const busca = termo.trim().toLowerCase();
  const resultados = useMemo(() => {
    if (!busca) return [];
    return espacos
      .filter(
        (e) =>
          e.endereco.toLowerCase().includes(busca) ||
          e.sku.includes(busca.replace(/\D/g, "")) ||
          (descricoes.get(e.sku) ?? e.descricao).toLowerCase().includes(busca),
      )
      .slice(0, 40);
  }, [espacos, busca, descricoes]);

  const irPara = (endereco: string) => {
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === endereco));
    setTermo("");
    if (alvo) setRackAtual(alvo.rack);
    setSelecionada(endereco);
    setAberta(endereco);
    requestAnimationFrame(() =>
      document.getElementById(`cx-${endereco}`)?.scrollIntoView({ block: "center" }),
    );
  };

  /** 1º toque seleciona; 2º toque na MESMA posição abre a bipagem/edição. */
  const tocar = (endereco: string) => {
    if (selecionada === endereco) setAberta(endereco);
    else {
      setSelecionada(endereco);
      setAberta(null);
    }
  };

  const avancar = (endereco: string) => {
    const lista = bloco?.posicoes ?? [];
    const i = lista.findIndex((p) => p.endereco === endereco);
    const prox = lista[i + 1]?.endereco ?? null;
    setSelecionada(prox);
    setAberta(prox);
    if (prox)
      requestAnimationFrame(() =>
        document.getElementById(`cx-${prox}`)?.scrollIntoView({ block: "center" }),
      );
  };

  const posSel = bloco?.posicoes.find((p) => p.endereco === aberta) ?? null;

  return (
    <AppShell title="Caixas Fechadas">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" onPointerDown={liberarAudio}>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="SKU, descrição ou endereço (ex.: Rack3-2C)"
            className="h-11 pl-9"
          />
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant={edicao ? "default" : "secondary"}
            onClick={() => {
              liberarAudio();
              setEdicao((v) => !v);
              setSelecionada(null);
              setAberta(null);
            }}
          >
            {edicao ? <Pencil className="size-4" /> : <Eye className="size-4" />}
            {edicao ? "Editando" : "Visualizando"}
          </Button>
          <Button variant="outline" onClick={() => void sincronizar()} disabled={sincronizando}>
            {sincronizando ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">
          {resumo.ocupados} de {resumo.total} espaços ocupados
        </span>
        <span className="font-semibold text-success">{resumoFisico.livres} posições livres</span>
        <span className="font-semibold text-warning-foreground">{resumoFisico.ocupadas} ocupadas</span>
        <span className="font-semibold text-destructive">{resumoFisico.cheias} cheias/bloqueadas</span>
        <button
          type="button"
          onClick={() => setPainelValidade((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 font-semibold"
        >
          <CalendarClock className="size-3.5 text-warning" />
          {resumo.vencidos} vencidos • {resumo.criticos} críticos • {resumo.atencao} atenção
        </button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => {
            if (!espacos.length) {
              toast.error("Nada para exportar ainda.");
              return;
            }
            const url = URL.createObjectURL(gerarXlsxCaixas(espacos));
            const a = document.createElement("a");
            a.href = url;
            a.download = nomeArquivoCaixas();
            a.click();
            URL.revokeObjectURL(url);
            toast.success("Planilha de endereçamento gerada.");
          }}
        >
          <Download className="size-3.5" /> Exportar endereçamento
        </Button>
      </div>

      {painelValidade && <PainelValidade espacos={espacos} onIr={irPara} />}

      {resultados.length > 0 && (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {resultados.map((e) => (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => irPara(e.endereco)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent"
              >
                <span className="font-mono text-sm font-semibold">{e.sku || "—"}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {descricoes.get(e.sku) || e.descricao || "espaço vazio"}
                </span>
                {e.validade && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {rotuloValidade(e.validade)}
                  </span>
                )}
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {carregando ? (
        <div className="mt-10 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : !espacos.length ? (
        <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <AlertTriangle className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Nenhum espaço carregado ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Toque no botão de sincronizar para trazer a planilha online.
          </p>
          <Button className="mt-4" onClick={() => void sincronizar()} disabled={sincronizando}>
            {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Sincronizar planilha
          </Button>
        </div>
      ) : (
        <>
          <div className="sticky top-14 z-20 -mx-4 mt-3 mb-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
            <div className="flex gap-1 overflow-x-auto pb-1">
              {blocos.map((b) => (
                <button
                  key={b.rack}
                  onClick={() => {
                    setRackAtual(b.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                  className={cn(
                    "min-w-14 shrink-0 rounded-md border border-border px-2 py-1.5 font-mono text-xs font-bold",
                    b.rack === bloco?.rack ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  Rack {b.rack}
                </button>
              ))}
            </div>
          </div>

          {bloco && (
            <>
              <RackCaixas
                bloco={bloco}
                selecionada={selecionada}
                onSelecionar={tocar}
                descricoes={descricoes}
                statusPosicoes={statusPosicoes}
              />
              <div className="mt-3 flex justify-between gap-2">
                <Button
                  variant="secondary"
                  disabled={indice <= 0}
                  onClick={() => {
                    setRackAtual(blocos[indice - 1]!.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                >
                  <ChevronLeft className="size-4" /> Anterior
                </Button>
                <Button
                  variant="secondary"
                  disabled={indice >= blocos.length - 1}
                  onClick={() => {
                    setRackAtual(blocos[indice + 1]!.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                >
                  Próximo <ChevronRight className="size-4" />
                </Button>
              </div>
            </>
          )}
        </>
      )}

      {posSel && (
        <PainelPosicaoCaixa
          key={posSel.endereco}
          pos={posSel}
          edicao={edicao}
          descricoes={descricoes}
          skuExiste={skuExiste}
          nomes={nomesResponsaveis}
          statusOficiais={statusOficiais}
          erroListas={erroListas}
          statusFisico={statusPosicoes[posSel.endereco]?.status ?? "livre"}
          onStatusFisico={async (status) => {
            try {
              await salvarStatusPosicaoCaixa(posSel, status);
              await atualizarStatusPosicoes();
              toast.success(`Posição marcada como ${rotuloStatusPosicaoCaixa[status].toLowerCase()}.`);
            } catch (erro) {
              toast.error(erro instanceof Error ? erro.message : "Falha ao alterar a posição.");
            }
          }}
          onAplicar={aplicar}
          onFechar={() => setAberta(null)}
          onProxima={() => avancar(posSel.endereco)}
        />
      )}
    </AppShell>
  );
}

function PainelValidade({
  espacos,
  onIr,
}: {
  espacos: EspacoCaixa[];
  onIr: (endereco: string) => void;
}) {
  const [rack, setRack] = useState("");
  const racks = useMemo(
    () => [...new Set(espacos.map((e) => e.rack))].sort(ordemNatural),
    [espacos],
  );
  const lista = useMemo(
    () => porValidade(espacos).filter((e) => !rack || e.rack === rack).slice(0, 80),
    [espacos, rack],
  );
  return (
    <section className="mt-3 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
        <h2 className="mr-2 text-sm font-semibold">Controle de validade</h2>
        <button
          onClick={() => setRack("")}
          className={cn(
            "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
            !rack && "border-primary text-primary",
          )}
        >
          todos
        </button>
        {racks.map((r) => (
          <button
            key={r}
            onClick={() => setRack(r)}
            className={cn(
              "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
              rack === r && "border-primary text-primary",
            )}
          >
            {r}
          </button>
        ))}
      </header>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {lista.map((e) => {
          const estado = estadoValidade(e.validade);
          return (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => onIr(e.endereco)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent"
              >
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold",
                    estado === "vencido"
                      ? "bg-destructive/15 text-destructive"
                      : estado === "critico"
                        ? "bg-destructive/10 text-destructive"
                        : estado === "atencao"
                          ? "bg-warning/15 text-warning-foreground"
                          : "bg-muted text-muted-foreground",
                  )}
                >
                  {rotuloValidade(e.validade)}
                </span>
                <span className="font-mono text-sm font-semibold">{e.sku}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {e.descricao}
                </span>
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
              </button>
            </li>
          );
        })}
        {!lista.length && (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">
            Nenhum produto com validade informada.
          </li>
        )}
      </ul>
    </section>
  );
}

function RackCaixas({
  bloco,
  selecionada,
  onSelecionar,
  descricoes,
  statusPosicoes,
}: {
  bloco: BlocoCaixa;
  selecionada: string | null;
  onSelecionar: (endereco: string) => void;
  descricoes: Map<string, string>;
  statusPosicoes: Record<string, EstadoPosicaoCaixa>;
}) {
  const ocupadas = bloco.posicoes.filter((p) => p.espacos.some((e) => e.sku)).length;
  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="truncate text-sm font-semibold tracking-wide uppercase">Rack {bloco.rack}</h2>
        <span className="text-[11px] text-muted-foreground">
          {ocupadas}/{bloco.posicoes.length} posições com produto
        </span>
      </header>
      <div className="overflow-x-auto p-2">
        <div
          className="grid min-w-fit gap-2"
          style={{ gridTemplateColumns: `3.5rem repeat(${bloco.colunas.length}, minmax(8.5rem,1fr))` }}
        >
          <span />
          {bloco.colunas.map((c) => (
            <span key={c} className="pb-1 text-center text-[11px] font-semibold text-muted-foreground">
              {c}
            </span>
          ))}
          {bloco.linhas.map((l) => (
            <LinhaCaixas
              key={l.linha}
              linha={l.linha}
              colunas={bloco.colunas}
              posicoes={l.posicoes}
              selecionada={selecionada}
              onSelecionar={onSelecionar}
              descricoes={descricoes}
              statusPosicoes={statusPosicoes}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function LinhaCaixas({
  linha,
  colunas,
  posicoes,
  selecionada,
  onSelecionar,
  descricoes,
  statusPosicoes,
}: {
  linha: string;
  colunas: string[];
  posicoes: PosicaoCaixa[];
  selecionada: string | null;
  onSelecionar: (endereco: string) => void;
  descricoes: Map<string, string>;
  statusPosicoes: Record<string, EstadoPosicaoCaixa>;
}) {
  return (
    <>
      <span className="grid place-content-center rounded-md bg-secondary px-1 text-center text-[11px] leading-tight font-bold text-muted-foreground">
        <span className="block">Linha</span>
        <span className="block text-base">{linha}</span>
      </span>
      {colunas.map((c) => {
        const pos = posicoes.find((p) => p.coluna === c);
        if (!pos) return <div key={c} className="rounded-md border border-dashed border-border/50" />;
        return (
          <CelulaCaixa
            key={c}
            pos={pos}
            selecionada={selecionada === pos.endereco}
            onSelecionar={onSelecionar}
            descricoes={descricoes}
            statusFisico={statusPosicoes[pos.endereco]?.status ?? "livre"}
          />
        );
      })}
    </>
  );
}

function CelulaCaixa({
  pos,
  selecionada,
  onSelecionar,
  descricoes,
  statusFisico,
}: {
  pos: PosicaoCaixa;
  selecionada: boolean;
  onSelecionar: (endereco: string) => void;
  descricoes: Map<string, string>;
  statusFisico: StatusFisicoCaixa;
}) {
  const ocupados = pos.espacos.filter((e) => e.sku);
  const pior = ocupados.reduce<string | null>((acc, e) => {
    const s = estadoValidade(e.validade);
    const peso = { vencido: 3, critico: 2, atencao: 1, ok: 0 } as Record<string, number>;
    if (!s) return acc;
    return !acc || (peso[s] ?? 0) > (peso[acc] ?? 0) ? s : acc;
  }, null);
  return (
    <button
      id={`cx-${pos.endereco}`}
      type="button"
      onClick={() => onSelecionar(pos.endereco)}
      className={cn(
        "min-h-24 rounded-md border p-1.5 text-left",
        ocupados.length ? CORES[pior ?? "ok"] : "border-dashed border-border",
        statusFisico === "cheia" && "border-destructive bg-destructive/10",
        statusFisico === "ocupada" && !ocupados.length && "border-warning bg-warning/10",
        selecionada && "border-primary ring-2 ring-primary",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold text-muted-foreground">
          L{pos.linha} • {pos.coluna}
        </span>
        <span className="rounded-full bg-card px-1.5 text-[9px] font-semibold text-muted-foreground">
          {rotuloStatusPosicaoCaixa[statusFisico]}
        </span>
      </div>
      {ocupados.length ? (
        <ul className="mt-1 space-y-0.5">
          {ocupados.slice(0, 4).map((e) => (
            <li key={e.sheetRow} className="flex items-center gap-1">
              <span className="font-mono text-[11px] leading-tight font-bold">{e.sku}</span>
              <span className="ml-auto text-[9px] text-muted-foreground">
                {rotuloValidade(e.validade)}
              </span>
            </li>
          ))}
          {ocupados.length > 4 && (
            <li className="text-[9px] text-muted-foreground">+{ocupados.length - 4} espaço(s)</li>
          )}
        </ul>
      ) : (
        <p className="mt-2 text-[10px] font-medium text-muted-foreground uppercase">vazio</p>
      )}
      {ocupados[0] && (
        <p className="mt-1 line-clamp-1 text-[9px] text-muted-foreground">
          {descricoes.get(ocupados[0].sku) || ocupados[0].descricao}
        </p>
      )}
    </button>
  );
}

/** Painel de operação: 6 espaços com SKU + validade, bipagem e avanço. */
function PainelPosicaoCaixa({
  pos,
  edicao,
  descricoes,
  skuExiste,
  nomes,
  onAplicar,
  onFechar,
  onProxima,
}: {
  pos: PosicaoCaixa;
  edicao: boolean;
  descricoes: Map<string, string>;
  skuExiste: (sku: string) => boolean;
  /** nomes oficiais da planilha para o campo "Quem retirou?" */
  nomes: string[];
  onAplicar: (espaco: EspacoCaixa, mudanca: Partial<EspacoCaixa>, acao: string) => void;
  onFechar: () => void;
  onProxima: () => void;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const [valor, setValor] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessaoBipagem = useRef(false);

  const focar = useCallback(() => {
    if (!edicao || !sessaoBipagem.current) return;
    requestAnimationFrame(() => campo.current?.focus({ preventScroll: true }));
  }, [edicao]);

  useEffect(() => {
    // Abrir uma posição apenas revela seus seis espaços. A bipagem só começa
    // depois de um toque explícito no espaço de SKU.
    sessaoBipagem.current = false;
    setAtivo(null);
    setValor("");
  }, [pos.endereco]);

  useEffect(() => {
    setValor("");
    focar();
  }, [ativo, focar]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const gravar = (bruto: string) => {
    if (timer.current) clearTimeout(timer.current);
    const espaco = pos.espacos.find((e) => e.slot === ativo);
    setValor("");
    if (!espaco) return;
    const sku = extrairSku(bruto);
    if (!sku || sku.length !== 5) {
      somErro();
      toast.error("✕ SKU não identificado no código lido");
      focar();
      return;
    }
    if (!skuExiste(sku)) {
      somErro();
      toast.error(`✕ SKU ${sku} não encontrado na Base Geral`);
      focar();
      return;
    }
    if (espaco.sku && espaco.sku !== sku) somAtencao();
    else somSucesso();
    onAplicar(
      espaco,
      {
        sku,
        descricao: descricoes.get(sku) || espaco.descricao,
        status: "Disponivel",
        // bipagem não mexe no responsável: ele só entra na retirada
        responsavel: espaco.responsavel,
      },
      espaco.sku ? "Troca de SKU em Caixas Fechadas" : "Endereçamento em Caixas Fechadas",
    );
    toast.success(`✓ ${sku} → ${pos.endereco} • espaço ${ativo}`, { duration: 900 });
    // agora a validade deste espaço
    requestAnimationFrame(() =>
      document.getElementById(`val-${espaco.sheetRow}`)?.focus({ preventScroll: true }),
    );
  };

  const digitar = (v: string) => {
    const limpo = v.replace(/\D/g, "").slice(0, 30);
    setValor(limpo);
    if (timer.current) clearTimeout(timer.current);
    if (limpo.length >= 5) timer.current = setTimeout(() => gravar(limpo), 280);
  };

  const proximoEspaco = () => {
    const prox = pos.espacos.find((e) => ativo === null || e.slot > ativo);
    if (prox) setAtivo(prox.slot);
    else onProxima();
  };

  const iniciarBipagem = (slot: number) => {
    liberarAudio();
    sessaoBipagem.current = true;
    setAtivo(slot);
    setValor("");
  };

  const ocupados = pos.espacos.filter((e) => e.sku).length;
  /** quem retirou fisicamente a caixa — escolhido manualmente, nunca a conta logada */
  const [quemRetirou, setQuemRetirou] = useState("");

  return (
    <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-border bg-card px-4 pt-3 pb-4 shadow-[0_-6px_20px_-12px_rgba(0,0,0,0.3)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {pos.endereco} — Rack {pos.rack} • Linha {pos.linha} • Coluna {pos.coluna}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {ocupados}/{pos.espacos.length} espaços ocupados
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onFechar} aria-label="Fechar posição">
          <X className="size-4" />
        </Button>
      </div>

      {edicao && (
        <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="shrink-0 font-semibold uppercase">Quem retirou?</span>
          <select
            value={quemRetirou}
            onChange={(ev) => setQuemRetirou(ev.target.value)}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="">Selecionar nome</option>
            {nomes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}

      <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {pos.espacos.map((e) => {
          const estado = estadoValidade(e.validade);
          const editandoEste = edicao && e.slot === ativo && !e.sku;
          return (
            <li
              key={e.sheetRow}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2 py-1.5",
                e.sku ? CORES[estado ?? "ok"] : "border-dashed border-border",
                edicao && e.slot === ativo && "ring-2 ring-primary",
              )}
            >
              <button
                type="button"
                onClick={() => edicao && iniciarBipagem(e.slot)}
                className="w-4 shrink-0 text-center text-[10px] text-muted-foreground"
              >
                {e.slot}
              </button>
              <div className="min-w-0 flex-1">
                {e.sku ? (
                  <>
                    <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                      {e.sku}
                      {e.status.toLowerCase().startsWith("retir") && (
                        <span className="rounded bg-muted px-1 text-[9px] font-semibold uppercase">
                          retirado
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {descricoes.get(e.sku) || e.descricao || "Produto"}
                    </p>
                  </>
                ) : editandoEste ? (
                  <input
                    ref={campo}
                    value={valor}
                    onChange={(ev) => digitar(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter") {
                        ev.preventDefault();
                        gravar(valor);
                      }
                    }}
                    inputMode="numeric"
                    placeholder="Digitar ou bipar SKU"
                    className="h-8 w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/70"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={!edicao}
                    onClick={() => iniciarBipagem(e.slot)}
                    className="w-full py-1 text-left text-[11px] text-muted-foreground disabled:cursor-default"
                  >
                    {edicao ? "livre — tocar para bipar" : "livre"}
                  </button>
                )}
              </div>

              {edicao ? (
                <div className="flex shrink-0 items-center gap-1">
                  <CampoValidade
                    id={`val-${e.sheetRow}`}
                    valor={e.validade}
                    onSalvar={(iso) => {
                      onAplicar(e, { validade: iso }, "Validade em Caixas Fechadas");
                      proximoEspaco();
                    }}
                  />
                  {e.sku && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          const retirado = e.status.toLowerCase().startsWith("retir");
                          if (!retirado && !quemRetirou) {
                            toast.error("Selecione quem retirou a caixa.");
                            return;
                          }
                          onAplicar(
                            e,
                            {
                              status: retirado ? "Disponivel" : "Retirado",
                              // o nome gravado é exatamente o selecionado na lista
                              responsavel: retirado ? "" : quemRetirou,
                            },
                            retirado
                              ? "Reposição em Caixas Fechadas"
                              : "Retirada em Caixas Fechadas",
                          );
                        }}
                      >
                        {e.status.toLowerCase().startsWith("retir") ? "Repor" : "Retirar"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive"
                        aria-label={`Liberar espaço ${e.slot}`}
                        onClick={() => {
                          somAtencao();
                          onAplicar(
                            e,
                            {
                              sku: "",
                              descricao: "",
                              validade: null,
                              status: "Disponivel",
                              responsavel: "",
                            },
                            "Liberação de espaço em Caixas Fechadas",
                          );
                          iniciarBipagem(e.slot);
                        }}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <span className="shrink-0 font-mono text-[11px] font-semibold text-muted-foreground">
                  {rotuloValidade(e.validade)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {!edicao
            ? "Modo visualização — toque em EDITANDO no topo para endereçar."
            : "Bipe o SKU, informe a validade (MM/AAAA) e o próximo espaço já fica pronto."}
        </p>
        {edicao && (
          <Button variant="secondary" onMouseDown={(ev) => ev.preventDefault()} onClick={proximoEspaco}>
            <SkipForward className="size-4" /> Próximo
          </Button>
        )}
      </div>
    </div>
  );
}

/** Validade por calendário: dia, mês e ano são escolhidos, sem digitação. */
function CampoValidade({
  id,
  valor,
  onSalvar,
}: {
  id: string;
  valor: string | null;
  onSalvar: (iso: string | null) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const data = valor ? new Date(`${valor}T12:00:00`) : undefined;
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "flex h-7 w-24 items-center justify-center gap-1 rounded-md border border-border bg-background px-1 font-mono text-[11px] font-semibold",
            !valor && "text-muted-foreground",
          )}
        >
          <CalendarIcon className="size-3 shrink-0" />
          {valor ? `${valor.slice(8, 10)}/${valor.slice(5, 7)}/${valor.slice(0, 4)}` : "validade"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          startMonth={new Date(new Date().getFullYear() - 3, 0)}
          endMonth={new Date(new Date().getFullYear() + 10, 11)}
          defaultMonth={data ?? new Date()}
          {...(data ? { selected: data } : {})}
          onSelect={(d?: Date) => {
            if (!d) return;
            setAberto(false);
            onSalvar(iso(d));
          }}
        />
        <div className="flex justify-between gap-2 border-t border-border p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAberto(false);
              onSalvar(null);
            }}
          >
            Limpar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setAberto(false)}>
            Fechar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
