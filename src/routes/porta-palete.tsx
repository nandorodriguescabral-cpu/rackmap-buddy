import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Search,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { extrairSku, normalizarSku } from "@/lib/sku";
import { SeloMarca } from "@/components/SeloMarca";
import { cn } from "@/lib/utils";
import { liberarAudio, somAtencao, somErro, somSucesso } from "@/lib/sons";

import { useApp } from "@/lib/store";
import {
  agruparRacksPP,
  carregarPortaPalete,
  enviarPendentesPP,
  exportarPortaPalete,
  iniciarSyncPP,
  ordemNatural,
  rotuloCurtoPP,
  rotuloEndereco,
  salvarPosicaoPP,
  type BlocoRackPP,
  type ItemPP,
  type PosicaoPP,
} from "@/lib/portapalete";

type PPSearch = { pos?: string };

export const Route = createFileRoute("/porta-palete")({
  validateSearch: (search: Record<string, unknown>): PPSearch =>
    typeof search["pos"] === "string" ? { pos: search["pos"] } : {},
  head: () => ({
    meta: [
      { title: "Porta-Palete — VD ROCCO" },
      {
        name: "description",
        content:
          "Mapa visual do porta-palete organizado por rua, rack, linha e coluna, com até 6 SKUs por posição, bipagem e controle de caixas.",
      },
      { property: "og:title", content: "Porta-Palete — VD ROCCO" },
      { property: "og:description", content: "Mapa dinâmico com 6 espaços de SKU por posição." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PortaPalete,
});


/** Fisicamente cada posição comporta até 6 SKUs. */
const SLOTS = 6;

function PortaPalete() {
  const { pos: posBuscada } = Route.useSearch();
  const { pronto, carregar, materiais, produtos, config } = useApp();
  const [posicoes, setPosicoes] = useState<PosicaoPP[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [blocoKey, setBlocoKey] = useState<string | null>(null);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  /** Dois modos claros: VISUALIZAÇÃO (consulta) e EDIÇÃO (bipagem). */
  const [edicao, setEdicao] = useState(false);
  /** Avanço automático para a próxima posição após cada bipagem válida. */
  const [avancoAuto, setAvancoAuto] = useState(true);
  /** Fila em memória: garante que dois salvamentos nunca se atropelem. */
  const gravacoes = useRef<Promise<unknown>>(Promise.resolve());


  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    iniciarSyncPP();
    void carregarPortaPalete().then((p) => {
      setPosicoes(p);
      setCarregando(false);
    });
    // ao sair da aba, garante que nada fique só no cache
    return () => {
      void enviarPendentesPP();
    };
  }, []);

  const descricoes = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);

  /** Base oficial de SKUs: a bipagem só aceita códigos que existem nela. */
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



  // estrutura 100% dinâmica: nasce da planilha ativa, em ordem natural
  const blocos = useMemo(() => agruparRacksPP(posicoes), [posicoes]);
  const ruas = useMemo(() => [...new Set(blocos.map((b) => b.rua))].sort(ordemNatural), [blocos]);
  const bloco = blocos.find((b) => b.key === blocoKey) ?? blocos[0];
  const ruaAtual = bloco?.rua ?? ruas[0] ?? "";
  const racksVisiveis = blocos.filter((b) => b.rua === ruaAtual);
  const indice = racksVisiveis.findIndex((b) => b.key === bloco?.key);

  /** Abertura direta vinda da Pesquisa: já posiciona no rack e destaca a posição. */
  useEffect(() => {
    if (!posBuscada || !blocos.length) return;
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.id === posBuscada));
    if (!alvo) return;
    setBlocoKey(alvo.key);
    setSelecionada(posBuscada);
    requestAnimationFrame(() =>
      document.getElementById(`pp-${posBuscada}`)?.scrollIntoView({ block: "center" }),
    );
  }, [posBuscada, blocos]);

  /** Salva localmente primeiro (instantâneo) e sincroniza em segundo plano. */
  const aplicar = useCallback((pos: PosicaoPP, itens: ItemPP[]) => {
    const limpos = itens.filter((i) => i.caixas > 0);
    setPosicoes((ps) => ps.map((p) => (p.id === pos.id ? { ...p, itens: limpos } : p)));
    gravacoes.current = gravacoes.current
      .then(() => salvarPosicaoPP(pos, itens))
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao salvar a posição"));
  }, []);

  /**
   * LIMPAR RACK = remove apenas os ENDEREÇAMENTOS deste rack.
   * Os produtos e os SKUs continuam cadastrados na Base Geral.
   */
  const limparRack = useCallback(
    (alvo: BlocoRackPP) => {
      const comItens = alvo.posicoes.filter((p) => p.itens.length);
      if (!comItens.length) {
        toast.info("Este rack já está sem endereçamentos.");
        return;
      }
      for (const p of comItens) aplicar(p, []);
      setSelecionada(null);
      toast.success(`Rack ${alvo.rack} limpo — ${comItens.length} posição(ões) liberada(s).`);
    },
    [aplicar],
  );




  const busca = termo.trim().toLowerCase();
  const skuBuscado = busca.replace(/\D/g, "").length >= 3 ? normalizarSku(busca) : "";

  /** Busca por SKU, descrição ou endereço (rua, rack, linha, coluna). */
  const resultados = useMemo(() => {
    if (!busca) return [];
    const casaEndereco = (p: PosicaoPP) =>
      `${p.label} ${p.rua ?? ""} ${p.rack ?? ""} ${p.linha ?? ""} ${p.coluna ?? ""}`
        .toLowerCase()
        .includes(busca);
    return posicoes
      .flatMap((p) =>
        p.itens
          .filter(
            (i) =>
              i.sku.includes(busca) ||
              (skuBuscado && i.sku === skuBuscado) ||
              (descricoes.get(i.sku) ?? "").toLowerCase().includes(busca) ||
              casaEndereco(p),
          )
          .map((i) => ({ pos: p, item: i as ItemPP | null })),
      )
      .concat(
        posicoes.filter((p) => !p.itens.length && casaEndereco(p)).map((p) => ({ pos: p, item: null })),
      )
      .slice(0, 40);
  }, [posicoes, busca, skuBuscado, descricoes]);

  const irPara = (pos: PosicaoPP) => {
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.id === pos.id));
    setTermo("");
    if (alvo) setBlocoKey(alvo.key);
    setSelecionada(pos.id);
    requestAnimationFrame(() =>
      document.getElementById(`pp-${pos.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  };

  /** Próxima posição do rack, na ordem linha → coluna. */
  const proximaPosicao = useCallback(
    (id: string): string | null => {
      const lista = bloco?.posicoes ?? [];
      const i = lista.findIndex((p) => p.id === id);
      return lista[i + 1]?.id ?? null;
    },
    [bloco],
  );

  const avancarPosicao = useCallback(
    (id: string) => {
      const prox = proximaPosicao(id);
      setSelecionada(prox);
      if (prox)
        requestAnimationFrame(() =>
          document.getElementById(`pp-${prox}`)?.scrollIntoView({ block: "center" }),
        );
    },
    [proximaPosicao],
  );

  const exportar = async () => {
    setOcupado(true);
    try {
      const r = await exportarPortaPalete(posicoes);
      if (!r) {
        toast.error("Nenhuma planilha original de Porta-Palete na nuvem.");
        return;
      }
      const a = document.createElement("a");
      a.href = r.url;
      a.download = r.nome;
      a.click();
      toast.success("Arquivo gerado com a formatação original.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setOcupado(false);
    }
  };

  const posSel = posicoes.find((p) => p.id === selecionada) ?? null;
  const ocupadas = posicoes.filter((p) => p.itens.length).length;

  return (
    <AppShell title="Porta-Palete">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" onPointerDown={liberarAudio}>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="SKU, descrição ou endereço (rua, rack, linha, coluna)"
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
            }}
          >
            {edicao ? <Pencil className="size-4" /> : <Eye className="size-4" />}
            {edicao ? "Editando" : "Visualizando"}
          </Button>
          <Button variant="outline" onClick={() => void exportar()} disabled={ocupado || !posicoes.length}>
            {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          </Button>
        </div>
      </div>

      {!carregando && posicoes.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            {ocupadas} de {posicoes.length} posições com SKU • até {SLOTS} SKUs por posição
          </span>
          {edicao ? (
            <label className="flex items-center gap-1.5 font-medium text-foreground">
              <input
                type="checkbox"
                checked={avancoAuto}
                onChange={(e) => setAvancoAuto(e.target.checked)}
                className="size-3.5 accent-[hsl(var(--primary))]"
              />
              avançar automaticamente após bipar
            </label>
          ) : (
            <span className="font-medium">Modo visualização — nenhuma alteração é possível.</span>
          )}
        </div>
      )}


      {resultados.length > 0 && (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {resultados.map(({ pos, item }, i) => (
            <li key={`${pos.id}-${item?.sku ?? "vazia"}-${i}`}>
              <button
                type="button"
                onClick={() => irPara(pos)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent"
              >
                {item ? (
                  <>
                    <span className="font-mono text-sm font-semibold">{item.sku}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {descricoes.get(item.sku) || "Produto"} • {item.caixas} cx
                    </span>
                  </>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    posição vazia
                  </span>
                )}
                <span className="shrink-0 text-[11px] font-medium text-primary">{pos.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {carregando ? (
        <div className="mt-10 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : !posicoes.length ? (
        <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <Boxes className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Nenhuma posição de Porta-Palete ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Importe a planilha do Porta-Palete em Importação de Dados para começar.
          </p>
        </div>
      ) : (
        <>
          <div className="sticky top-14 z-20 -mx-4 mt-3 mb-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
            {ruas.length > 1 && (
              <div className="flex gap-1 overflow-x-auto pb-1">
                {ruas.map((r) => (
                  <button
                    key={r}
                    onClick={() => setBlocoKey(blocos.find((b) => b.rua === r)?.key ?? null)}
                    className={cn(
                      "shrink-0 rounded-full border border-border px-3 py-1 text-xs font-semibold",
                      r === ruaAtual ? "border-accent bg-accent text-accent-foreground" : "bg-card",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-1 flex gap-1 overflow-x-auto pb-1">
              {racksVisiveis.map((b) => (
                <button
                  key={b.key}
                  onClick={() => {
                    setBlocoKey(b.key);
                    setSelecionada(null);
                  }}
                  className={cn(
                    "min-w-11 shrink-0 rounded-md border border-border px-2 py-1.5 font-mono text-xs font-bold",
                    b.key === bloco?.key ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {b.rack}
                </button>
              ))}
            </div>
          </div>

          {bloco && (
            <>
              <RackPP
                bloco={bloco}
                selecionada={selecionada}
                onSelecionar={setSelecionada}
                descricoes={descricoes}
                edicao={edicao}
                onLimparRack={() => limparRack(bloco)}
              />
              <div className="mt-3 flex justify-between gap-2">
                <Button
                  variant="secondary"
                  disabled={indice <= 0}
                  onClick={() => {
                    setBlocoKey(racksVisiveis[indice - 1]!.key);
                    setSelecionada(null);
                  }}
                >
                  <ChevronLeft className="size-4" /> Anterior
                </Button>
                <Button
                  variant="secondary"
                  disabled={indice >= racksVisiveis.length - 1}
                  onClick={() => {
                    setBlocoKey(racksVisiveis[indice + 1]!.key);
                    setSelecionada(null);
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
        <PainelPosicao
          pos={posSel}
          edicao={edicao}
          descricoes={descricoes}
          skuExiste={skuExiste}
          onAplicar={aplicar}
          onFechar={() => setSelecionada(null)}
          onPular={() => avancarPosicao(posSel.id)}
          onProxima={avancoAuto ? () => avancarPosicao(posSel.id) : null}
        />
      )}

    </AppShell>
  );
}

/** Um Rack = um único bloco visual, com suas linhas e colunas. */
function RackPP({
  bloco,
  selecionada,
  onSelecionar,
  descricoes,
  edicao,
  onLimparRack,
}: {
  bloco: BlocoRackPP;
  selecionada: string | null;
  onSelecionar: (id: string) => void;
  descricoes: Map<string, string>;
  edicao: boolean;
  onLimparRack: () => void;
}) {
  const ocupadas = bloco.posicoes.filter((p) => p.itens.length).length;
  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="truncate text-sm font-semibold tracking-wide uppercase">
          {bloco.rua} • Rack {bloco.rack}
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] text-muted-foreground">
            {ocupadas}/{bloco.posicoes.length} ocupadas
          </span>
          {edicao && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="text-destructive">
                  <Trash2 className="size-4" /> Limpar rack
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Limpar todos os endereçamentos deste rack?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Esta ação remove os SKUs das posições do Rack {bloco.rack} ({bloco.rua}). Os produtos
                    continuam cadastrados na Base Geral — nada é excluído do sistema.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={onLimparRack}>Limpar rack</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </header>


      <div className="overflow-x-auto p-2">
        <div
          className="grid min-w-fit gap-2"
          style={{ gridTemplateColumns: `4rem repeat(${bloco.colunas.length}, minmax(10.5rem,1fr))` }}
        >
          <span />
          {bloco.colunas.map((c) => (
            <span key={c} className="pb-1 text-center text-[11px] font-semibold text-muted-foreground">
              Coluna {c}
            </span>
          ))}
          {bloco.linhas.map((l) => (
            <LinhaRack
              key={l.linha}
              linha={l.linha}
              colunas={bloco.colunas}
              posicoes={l.posicoes}
              selecionada={selecionada}
              onSelecionar={onSelecionar}
              descricoes={descricoes}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function LinhaRack({
  linha,
  colunas,
  posicoes,
  selecionada,
  onSelecionar,
  descricoes,
}: {
  linha: string;
  colunas: string[];
  posicoes: PosicaoPP[];
  selecionada: string | null;
  onSelecionar: (id: string) => void;
  descricoes: Map<string, string>;
}) {
  return (
    <>
      <span className="grid place-content-center rounded-md bg-secondary px-1 text-center text-[11px] leading-tight font-bold text-muted-foreground">
        <span className="block">Linha</span>
        <span className="block text-base">{linha}</span>
      </span>


      {colunas.map((c) => {
        const pos = posicoes.find((p) => (p.coluna?.trim() || "—") === c);
        if (!pos) return <div key={c} className="rounded-md border border-dashed border-border/50" />;
        return (
          <CelulaPP
            key={c}
            pos={pos}
            selecionada={selecionada === pos.id}
            onSelecionar={onSelecionar}
            descricoes={descricoes}
          />
        );
      })}
    </>
  );
}

function CelulaPP({
  pos,
  selecionada,
  onSelecionar,
  descricoes,
}: {
  pos: PosicaoPP;
  selecionada: boolean;
  onSelecionar: (id: string) => void;
  descricoes: Map<string, string>;
}) {
  const selos = useApp((s) => s.selos);
  return (
    <button
      id={`pp-${pos.id}`}
      type="button"
      // seleção puramente local: instantânea, sem rede e sem animação
      onPointerDown={() => onSelecionar(pos.id)}
      className={cn(
        "min-h-24 rounded-md border p-1.5 text-left",
        pos.itens.length ? "border-success/60 bg-secondary" : "border-dashed border-destructive/40",
        selecionada && "border-primary ring-2 ring-primary",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[9px] text-muted-foreground">{rotuloCurtoPP(pos)}</span>
        <span className="rounded-full bg-card px-1.5 text-[9px] font-semibold text-muted-foreground">
          {pos.itens.length}/{SLOTS}
        </span>
      </div>
      {pos.itens.length ? (
        <ul className="mt-1 space-y-0.5">
          {pos.itens.map((i) => (
            <li key={i.sku} className="flex items-center gap-1">
              <SeloMarca info={selos[i.sku]} className="size-3.5 text-[8px]" />
              <span className="font-mono text-[11px] leading-tight font-bold">{i.sku}</span>
              <span className="ml-auto text-[9px] text-muted-foreground">{i.caixas}cx</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[10px] font-medium text-muted-foreground uppercase">vazio</p>
      )}
      {pos.itens[0] && (
        <p className="mt-1 line-clamp-1 text-[9px] text-muted-foreground">
          {descricoes.get(pos.itens[0].sku) || ""}
        </p>
      )}
    </button>
  );
}

/** Painel de operação: 6 espaços, digitação manual, bipagem, caixas e pular. */
function PainelPosicao({
  pos,
  edicao,
  descricoes,
  skuExiste,
  onAplicar,
  onFechar,
  onPular,
  onProxima,
}: {
  pos: PosicaoPP;
  edicao: boolean;
  descricoes: Map<string, string>;
  skuExiste: (sku: string) => boolean;
  onAplicar: (pos: PosicaoPP, itens: ItemPP[]) => void;
  onFechar: () => void;
  onPular: () => void;
  /** quando definido, avança sozinho para a próxima posição após a bipagem */
  onProxima: (() => void) | null;
}) {
  const selos = useApp((s) => s.selos);
  const [valor, setValor] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** A nova posição já nasce ATIVA: o leitor pode bipar sem tocar na tela. */
  const focar = useCallback(() => {
    if (!edicao) return;
    requestAnimationFrame(() => campo.current?.focus({ preventScroll: true }));
  }, [edicao]);

  // Mantém o campo ativo na posição atual e a cada slot preenchido (A1→A2→…).
  useEffect(() => {
    setValor("");
    focar();
  }, [pos.id, pos.itens.length, focar]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /**
   * BIPAGEM DETERMINÍSTICA: o código completo é processado inteiro e apenas a
   * regra oficial de extração define o SKU. Nenhuma outra sequência de 5
   * dígitos do código pode ser usada, e nada de aproximação/pesquisa aqui.
   */
  const gravar = (bruto: string) => {
    if (timer.current) clearTimeout(timer.current);
    const sku = extrairSku(bruto);
    setValor("");
    if (!sku || sku.length !== 5) {
      somErro();
      toast.error("✕ SKU não identificado no código lido");
      focar();
      return;
    }
    if (!skuExiste(sku)) {
      somErro();
      toast.error(`✕ SKU ${sku} não encontrado na Base Geral`, {
        description: "Nenhum outro código da sequência é usado. Bipe novamente.",
      });
      focar();
      return;
    }
    /**
     * SKU REPETIDO NA MESMA POSIÇÃO: em vez de recusar, sobe +1 na
     * quantidade (caixas) do item já endereçado. O foco continua no campo
     * para bipagem contínua (ex.: 3 bipagens do 85124 → 85124 com 3 caixas).
     */
    const existente = pos.itens.find((i) => i.sku === sku);
    if (existente) {
      somSucesso();
      const novos = pos.itens.map((i) =>
        i.sku === sku ? { ...i, caixas: i.caixas + 1 } : i,
      );
      onAplicar(pos, novos);
      toast.success(`✓ ${sku} → ${existente.caixas + 1} caixas`, { duration: 900 });
      focar();
      return;
    }
    if (pos.itens.length >= SLOTS) {
      somErro();
      toast.error(`✕ Esta posição atingiu a capacidade máxima de ${SLOTS} SKUs.`);
      focar();
      return;
    }
    // Porta-Palete PERMITE o mesmo SKU em várias posições: nada é bloqueado aqui.
    somSucesso();
    const novos = [...pos.itens, { sku, caixas: 1 }];
    onAplicar(pos, novos);
    toast.success(`✓ SKU ${sku} salvo`, { duration: 900 });
    /**
     * AVANÇO: primeiro percorre os 6 slots DESTA coluna (A1→A6). Só quando a
     * coluna fica completa é que passamos para a próxima coluna (B1).
     */
    if (novos.length >= SLOTS && onProxima) onProxima();
    else focar();
  };

  /**
   * Espera o leitor terminar de enviar TODA a sequência antes de processar:
   * assim o sistema nunca captura um pedaço do código no meio da leitura.
   */
  const digitar = (v: string) => {
    const limpo = v.replace(/\D/g, "").slice(0, 30);
    setValor(limpo);
    if (timer.current) clearTimeout(timer.current);
    if (limpo.length >= 5) timer.current = setTimeout(() => gravar(limpo), 280);
  };


  const mudarQtd = (sku: string, delta: number) => {
    const itens = pos.itens.map((i) => (i.sku === sku ? { ...i, caixas: i.caixas + delta } : i));
    if (itens.find((i) => i.sku === sku)!.caixas <= 0) {
      somAtencao();
      toast.warning(`SKU ${sku} liberou o espaço (0 caixas)`);
    }
    onAplicar(pos, itens);
  };

  const livres = Math.max(SLOTS - pos.itens.length, 0);

  return (
    <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-border bg-card px-4 pt-3 pb-4 shadow-[0_-6px_20px_-12px_rgba(0,0,0,0.3)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{rotuloEndereco(pos, pos.label)}</p>
          <p className="text-[11px] text-muted-foreground">
            {pos.itens.length}/{SLOTS} espaços ocupados
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onFechar} aria-label="Fechar posição">
          <X className="size-4" />
        </Button>
      </div>

      <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {pos.itens.map((i, idx) => (
          <li
            key={i.sku}
            className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-2 py-1.5"
          >
            <span className="w-4 shrink-0 text-center text-[10px] text-muted-foreground">{idx + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                <SeloMarca info={selos[i.sku]} />
                {i.sku}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {descricoes.get(i.sku) || "Produto"}
              </p>
            </div>
            {edicao ? (
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, -1)}>
                  <Minus className="size-3.5" />
                </Button>
                <span className="w-6 text-center font-mono text-sm font-semibold">{i.caixas}</span>
                <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, 1)}>
                  <Plus className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-destructive"
                  onClick={() => onAplicar(pos, pos.itens.filter((x) => x.sku !== i.sku))}
                  aria-label={`Remover SKU ${i.sku}`}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            ) : (
              <span className="shrink-0 font-mono text-sm font-semibold text-primary">{i.caixas} cx</span>
            )}

          </li>
        ))}
        {edicao &&
          Array.from({ length: livres }, (_, k) => pos.itens.length + k).map((slot, k) => (
            <li
              key={`livre-${k}`}
              className={cn(
                "flex items-center gap-2 rounded-lg border border-dashed px-2 py-1",
                k === 0 ? "border-primary" : "border-border",
              )}
            >
              <span className="w-4 shrink-0 text-center text-[10px] text-muted-foreground">{slot + 1}</span>
              {k === 0 ? (
                <input
                  ref={campo}
                  autoFocus
                  value={valor}
                  onChange={(e) => digitar(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      gravar(valor);
                    }
                  }}
                  inputMode="numeric"
                  placeholder="Digitar ou bipar SKU"
                  className="h-8 w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/70"
                />
              ) : (
                <span className="text-[11px] text-muted-foreground">livre</span>
              )}
            </li>
          ))}
        {!edicao && !pos.itens.length && (
          <li className="rounded-lg border border-dashed border-border px-2 py-2 text-[11px] text-muted-foreground">
            Posição vazia.
          </li>
        )}
      </ul>

      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {!edicao
            ? "Modo visualização — toque em EDITANDO no topo para endereçar."
            : livres === 0
              ? `Posição cheia — máximo de ${SLOTS} SKUs.`
              : "Bipe: o SKU é salvo na hora e o próximo espaço (1→6) já fica pronto. Só depois do 6 passamos para a próxima coluna."}
        </p>
        {edicao && (
          <Button variant="secondary" onMouseDown={(e) => e.preventDefault()} onClick={onPular}>
            <SkipForward className="size-4" /> Pular posição
          </Button>
        )}
      </div>

    </div>
  );
}
