import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Grid3X3, Layers, MapPin, Plus, Save, Trash2 } from "lucide-react";
import { registrarAuditoria } from "@/lib/auditoria";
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
import { enderecoCompleto, useApp } from "@/lib/store";
import { extrairSku } from "@/lib/sku";
import { somErro, somSucesso } from "@/lib/sons";
import { cn } from "@/lib/utils";
import {
  criarLayout,
  excluirLayout,
  gravarSub,
  limparSub,
  listarLayouts,
  redimensionar,
  rotulosSub,
  salvarLayout,
  subendereco,
  type LayoutInterno,
} from "@/lib/layout-interno";

type Busca = { pos?: string };

export const Route = createFileRoute("/layout-interno")({
  validateSearch: (search: Record<string, unknown>): Busca =>
    search["pos"] == null || search["pos"] === "" ? {} : { pos: String(search["pos"]) },
  head: () => ({
    meta: [
      { title: "Layout interno e subendereçamento — VD ROCCO" },
      {
        name: "description",
        content:
          "Crie grades internas dentro de uma posição física e endereçe SKUs em subposições como A1, A2 ou B3.",
      },
      { property: "og:title", content: "Layout interno e subendereçamento — VD ROCCO" },
      {
        property: "og:description",
        content: "Subendereçamento próprio do VD ROCCO para posições com vários espaços menores.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pagina,
});

function Pagina() {
  const { pos } = Route.useSearch();
  const navigate = useNavigate();
  const { pronto, carregar, posicoes, produtos, materiais } = useApp();
  const [layouts, setLayouts] = useState<LayoutInterno[]>([]);
  const [carregandoLista, setCarregandoLista] = useState(true);
  const [ativo, setAtivo] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void listarLayouts()
      .then(setLayouts)
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao carregar layouts"))
      .finally(() => setCarregandoLista(false));
  }, []);

  useEffect(() => {
    if (!pos) return;
    const achado = layouts.find((l) => l.posicaoId === pos);
    if (achado) setAtivo(achado.id);
  }, [pos, layouts]);

  const descPorSku = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);

  const layout = layouts.find((l) => l.id === ativo) ?? null;

  const atualizar = (novo: LayoutInterno) => setLayouts((ls) => ls.map((l) => (l.id === novo.id ? novo : l)));

  const encontrados = useMemo(() => {
    const t = filtro.trim().toLowerCase();
    if (!t) return [];
    return layouts.flatMap((l) =>
      l.subposicoes
        .filter(
          (s) => s.sku.includes(t) || (descPorSku.get(s.sku) ?? "").toLowerCase().includes(t),
        )
        .map((s) => ({ layout: l, sub: s })),
    );
  }, [filtro, layouts, descPorSku]);

  return (
    <AppShell title="Layout interno">
      <p className="text-sm text-muted-foreground">
        Quando uma posição física guarda vários espaços menores, crie aqui a grade interna dela. O endereço
        oficial da planilha continua o mesmo — o subendereço (ex.: <strong>A2</strong>) pertence ao VD ROCCO.
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-4">
          <NovoLayout
            posicoes={posicoes}
            posInicial={pos ?? null}
            existentes={layouts}
            onCriado={(l) => {
              setLayouts((ls) => [...ls, l]);
              setAtivo(l.id);
            }}
          />

          <section className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <h2 className="text-sm font-semibold">Posições com layout interno</h2>
            {carregandoLista ? (
              <p className="mt-2 text-xs text-muted-foreground">Carregando…</p>
            ) : layouts.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Nenhum layout interno criado até agora.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {layouts.map((l) => (
                  <li key={l.id}>
                    <button
                      onClick={() => setAtivo(l.id)}
                      className={cn(
                        "w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold",
                        l.id === ativo ? "border-primary bg-primary/10 text-primary" : "border-border bg-card",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <Grid3X3 className="size-3.5 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{l.endereco}</span>
                      </span>
                      <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground">
                        {l.linhas}×{l.colunas} · {l.subposicoes.length} ocupada(s) ·{" "}
                        {l.sincronizar ? "sincroniza com planilha" : "somente VD ROCCO"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <h2 className="text-sm font-semibold">Pesquisar dentro dos layouts</h2>
            <Input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="SKU ou descrição"
              className="mt-2"
            />
            {filtro.trim() && (
              <ul className="mt-2 space-y-1">
                {encontrados.map(({ layout: l, sub }) => (
                  <li key={`${l.id}-${sub.id}`}>
                    <button
                      onClick={() => setAtivo(l.id)}
                      className="flex w-full items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                    >
                      <MapPin className="size-3 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{subendereco(l, sub.id)}</span>
                      <span className="shrink-0 font-mono font-bold">{sub.sku}</span>
                    </button>
                  </li>
                ))}
                {!encontrados.length && (
                  <li className="text-[11px] text-muted-foreground">Nada encontrado nos layouts internos.</li>
                )}
              </ul>
            )}
          </section>
        </div>

        {layout ? (
          <Editor
            layout={layout}
            descPorSku={descPorSku}
            onAtualizar={atualizar}
            onExcluido={(id) => {
              setLayouts((ls) => ls.filter((l) => l.id !== id));
              setAtivo(null);
            }}
            onVerNoMapa={() =>
              void navigate({ to: "/mapa", search: { modo: "visualizacao", pos: layout.posicaoId } })
            }
          />
        ) : (
          <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            <span>
              <Layers className="mx-auto mb-2 size-6" />
              Selecione uma posição com layout interno ou crie um novo.
            </span>
          </div>
        )}
      </div>
    </AppShell>
  );
}

/**
 * Campo numérico com EDIÇÃO LIVRE: o texto digitado fica num estado temporário
 * e só é validado/aplicado ao confirmar (Enter ou sair do campo). Assim o
 * usuário pode apagar tudo, usar Ctrl+A, Backspace etc. sem o sistema travar
 * o valor. Campo vazio ou inválido ao confirmar restaura o último valor válido.
 */
function CampoInteiro({
  valor,
  min,
  max,
  onAplicar,
  className,
  ariaLabel,
}: {
  valor: number;
  min: number;
  max: number;
  onAplicar: (v: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [texto, setTexto] = useState(String(valor));
  const [focado, setFocado] = useState(false);

  // fora de edição, o campo sempre reflete o valor aplicado
  useEffect(() => {
    if (!focado) setTexto(String(valor));
  }, [valor, focado]);

  const aplicar = () => {
    const n = Number(texto);
    if (texto.trim() === "" || !Number.isInteger(n) || n < min) {
      setTexto(String(valor));
      return;
    }
    const v = Math.min(max, n);
    setTexto(String(v));
    if (v !== valor) onAplicar(v);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      value={texto}
      aria-label={ariaLabel}
      onFocus={(e) => {
        setFocado(true);
        e.target.select();
      }}
      onChange={(e) => setTexto(e.target.value.replace(/\D/g, "").slice(0, 2))}
      onBlur={() => {
        setFocado(false);
        aplicar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          aplicar();
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

function NovoLayout({
  posicoes,
  posInicial,
  existentes,
  onCriado,
}: {
  posicoes: ReturnType<typeof useApp.getState>["posicoes"];
  posInicial: string | null;
  existentes: LayoutInterno[];
  onCriado: (l: LayoutInterno) => void;
}) {
  const [rua, setRua] = useState("");
  const [rack, setRack] = useState("");
  const [linha, setLinha] = useState("");
  const [coluna, setColuna] = useState("");
  const [linhas, setLinhas] = useState(3);
  const [colunas, setColunas] = useState(4);
  const [sincronizar, setSincronizar] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // deep-link vindo do mapa: já preenche Rua → Rack → Linha → Coluna
  useEffect(() => {
    if (!posInicial) return;
    const p = posicoes.find((x) => x.id === posInicial);
    if (!p) return;
    setRua(p.estacao);
    setRack(String(p.rack));
    setLinha(p.linha);
    setColuna(p.coluna);
  }, [posInicial, posicoes]);

  const ruas = useMemo(() => [...new Set(posicoes.map((p) => p.estacao))], [posicoes]);
  const racks = useMemo(
    () =>
      [...new Set(posicoes.filter((p) => p.estacao === rua).map((p) => String(p.rack)))].sort(
        (a, b) => Number(a) - Number(b),
      ),
    [posicoes, rua],
  );
  const linhasDisp = useMemo(
    () => [...new Set(posicoes.filter((p) => p.estacao === rua && String(p.rack) === rack).map((p) => p.linha))],
    [posicoes, rua, rack],
  );
  const colunasDisp = useMemo(
    () =>
      [
        ...new Set(
          posicoes
            .filter((p) => p.estacao === rua && String(p.rack) === rack && p.linha === linha)
            .map((p) => p.coluna),
        ),
      ],
    [posicoes, rua, rack, linha],
  );

  const alvo = posicoes.find(
    (p) => p.estacao === rua && String(p.rack) === rack && p.linha === linha && p.coluna === coluna,
  );

  const criar = async () => {
    if (!alvo) {
      toast.error("Escolha uma posição existente na planilha");
      return;
    }
    if (existentes.some((l) => l.posicaoId === alvo.id)) {
      toast.error("Esta posição já possui layout interno");
      return;
    }
    setSalvando(true);
    try {
      const l = await criarLayout({
        posicaoId: alvo.id,
        endereco: enderecoCompleto(alvo),
        rua: alvo.estacao,
        rack: String(alvo.rack),
        linha: alvo.linha,
        coluna: alvo.coluna,
        linhas,
        colunas,
        sincronizar,
      });
      onCriado(l);
      toast.success("Layout interno criado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao criar layout");
    } finally {
      setSalvando(false);
    }
  };

  const campo = "w-full rounded-lg border border-border bg-background px-2 py-2 text-sm";

  return (
    <section className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <h2 className="text-sm font-semibold">Criar layout interno</h2>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Rua → Rack → Linha → Coluna. A estrutura vem sempre da planilha ativa.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold uppercase">
          Rua
          <select
            value={rua}
            onChange={(e) => {
              setRua(e.target.value);
              setRack("");
              setLinha("");
              setColuna("");
            }}
            className={campo}
          >
            <option value="">—</option>
            {ruas.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Rack
          <select
            value={rack}
            onChange={(e) => {
              setRack(e.target.value);
              setLinha("");
              setColuna("");
            }}
            className={campo}
          >
            <option value="">—</option>
            {racks.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Linha
          <select
            value={linha}
            onChange={(e) => {
              setLinha(e.target.value);
              setColuna("");
            }}
            className={campo}
          >
            <option value="">—</option>
            {linhasDisp.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Coluna
          <select value={coluna} onChange={(e) => setColuna(e.target.value)} className={campo}>
            <option value="">—</option>
            {colunasDisp.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Linhas internas
          <CampoInteiro valor={linhas} min={1} max={10} onAplicar={setLinhas} className={campo} ariaLabel="Linhas internas" />
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Colunas internas
          <CampoInteiro valor={colunas} min={1} max={12} onAplicar={setColunas} className={campo} ariaLabel="Colunas internas" />
        </label>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          checked={sincronizar}
          onChange={(e) => setSincronizar(e.target.checked)}
          className="size-4 accent-[var(--primary)]"
        />
        Sincronizar com planilha
      </label>
      <p className="text-[11px] text-muted-foreground">
        Desligado, o layout fica <strong>somente no VD ROCCO</strong> e não altera a planilha oficial.
      </p>
      <Button className="mt-2 w-full" onClick={() => void criar()} disabled={salvando || !alvo}>
        <Plus className="size-4" /> Criar layout
      </Button>
    </section>
  );
}

function Editor({
  layout,
  descPorSku,
  onAtualizar,
  onExcluido,
  onVerNoMapa,
}: {
  layout: LayoutInterno;
  descPorSku: Map<string, string>;
  onAtualizar: (l: LayoutInterno) => void;
  onExcluido: (id: string) => void;
  onVerNoMapa: () => void;
}) {
  const [subAtiva, setSubAtiva] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rotulos = rotulosSub(layout.linhas, layout.colunas);

  useEffect(() => {
    setSubAtiva(null);
    setValor("");
  }, [layout.id]);

  useEffect(() => {
    if (subAtiva) ref.current?.focus();
  }, [subAtiva, layout.subposicoes.length]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const persistir = (novo: LayoutInterno) => {
    onAtualizar(novo);
    void salvarLayout(novo).catch((e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Falha ao salvar layout"),
    );
  };

  /**
   * Bipagem — MESMAS REGRAS DA LINHA DE SEPARAÇÃO: extração dos 5 dígitos,
   * validação na Base Geral, som, histórico e avanço automático.
   * Não existe quantidade de caixas aqui (caixas = Porta-Palete).
   */
  const gravar = (bruto: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (!subAtiva) return;
    const sku = extrairSku(bruto);
    if (!sku) {
      somErro();
      setValor("");
      toast.error("✕ Código inválido");
      return;
    }
    if (!descPorSku.has(sku)) {
      somErro();
      setValor("");
      toast.error(`✕ SKU ${sku} não encontrado na Base Geral`);
      return;
    }
    const anterior = layout.subposicoes.find((s) => s.id === subAtiva);
    const outro = layout.subposicoes.find((s) => s.id !== subAtiva && s.sku === sku);
    persistir(gravarSub(layout, subAtiva, sku));
    registrarAuditoria({
      tipo: "enderecamento",
      acao: "ENDEREÇAMENTO INTERNO",
      sku,
      de: anterior ? `${subendereco(layout, subAtiva)} · ${anterior.sku}` : null,
      para: subendereco(layout, subAtiva),
    });
    somSucesso();
    setValor("");
    if (outro) toast.warning(`⚠ SKU ${sku} também está em ${subendereco(layout, outro.id)}`);
    else toast.success(`✓ SKU ${sku} em ${subendereco(layout, subAtiva)}`, { duration: 1200 });
    // avanço automático: próxima subposição livre da grade
    const i = rotulos.indexOf(subAtiva);
    const proxima = rotulos.slice(i + 1).find((r) => !layout.subposicoes.some((s) => s.id === r));
    setSubAtiva(proxima ?? null);
  };

  /** Limpa o subendereço (mesma regra de remoção da Linha de Separação). */
  const limpar = (sub: string, sku: string) => {
    persistir(limparSub(layout, sub));
    registrarAuditoria({
      tipo: "remocao",
      acao: "SUBENDEREÇO LIMPO",
      sku,
      de: subendereco(layout, sub),
    });
    toast.success(`Subendereço ${sub} liberado`);
  };

  const digitar = (v: string) => {
    const limpo = v.replace(/\D/g, "").slice(0, 30);
    setValor(limpo);
    if (timer.current) clearTimeout(timer.current);
    if (limpo.length >= 5) timer.current = setTimeout(() => gravar(limpo), 280);
  };

  return (
    <section className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2">
        <div>
          <h2 className="text-sm font-semibold">{layout.endereco}</h2>
          <p className="text-[11px] text-muted-foreground">
            Grade interna {layout.linhas}×{layout.colunas} ·{" "}
            {layout.sincronizar ? "sincroniza com planilha" : "somente VD ROCCO"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onVerNoMapa}>
            <MapPin className="size-4" /> Ver no mapa
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-destructive">
                <Trash2 className="size-4" /> Excluir layout
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir o layout interno desta posição?</AlertDialogTitle>
                <AlertDialogDescription>
                  Os subendereços serão removidos. A posição oficial {layout.endereco} continua intacta na
                  planilha.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    void excluirLayout(layout)
                      .then(() => {
                        onExcluido(layout.id);
                        toast.success("Layout interno excluído");
                      })
                      .catch((e: unknown) =>
                        toast.error(e instanceof Error ? e.message : "Falha ao excluir"),
                      );
                  }}
                >
                  Excluir
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-[11px] font-semibold uppercase">
          Linhas
          <CampoInteiro
            valor={layout.linhas}
            min={1}
            max={10}
            onAplicar={(v) => persistir(redimensionar(layout, v, layout.colunas))}
            className="ml-2 w-16 rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
            ariaLabel="Linhas do layout"
          />
        </label>
        <label className="text-[11px] font-semibold uppercase">
          Colunas
          <CampoInteiro
            valor={layout.colunas}
            min={1}
            max={12}
            onAplicar={(v) => persistir(redimensionar(layout, layout.linhas, v))}
            className="ml-2 w-16 rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
            ariaLabel="Colunas do layout"
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={layout.sincronizar}
            onChange={(e) => persistir({ ...layout, sincronizar: e.target.checked })}
            className="size-4 accent-[var(--primary)]"
          />
          Sincronizar com planilha
        </label>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Save className="size-3" /> alterações salvas automaticamente
        </span>
      </div>

      {subAtiva && (
        <div className="mt-3 rounded-lg border-2 border-primary bg-background p-2">
          <p className="text-[11px] font-bold uppercase">
            Endereçando {subendereco(layout, subAtiva)}
          </p>
          <input
            ref={ref}
            value={valor}
            onChange={(e) => digitar(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                gravar(valor);
              }
            }}
            inputMode="numeric"
            placeholder="bipe ou digite o código"
            className="mt-1 w-full bg-transparent text-center font-mono text-lg font-bold tracking-widest outline-none placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground"
          />
          <button
            onClick={() => setSubAtiva(null)}
            className="mt-1 w-full text-[11px] font-semibold text-muted-foreground uppercase"
          >
            cancelar
          </button>
        </div>
      )}

      <div
        className="mt-3 grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${layout.colunas}, minmax(0,1fr))` }}
      >
        {rotulos.map((r) => {
          const sub = layout.subposicoes.find((s) => s.id === r);
          return (
            <div
              key={r}
              className={cn(
                "min-h-20 rounded-md border p-1",
                sub ? "border-success/60 bg-secondary" : "border-dashed border-destructive/40 bg-background/40",
                subAtiva === r && "border-primary ring-2 ring-primary/40",
              )}
            >
              <button
                type="button"
                onClick={() => setSubAtiva(r)}
                className="block w-full text-left"
              >
                <span className="text-[9px] font-bold text-muted-foreground">{r}</span>
                {sub ? (
                  <>
                    <span className="block font-mono text-sm font-bold tracking-wider">{sub.sku}</span>
                    <span className="block truncate text-[9px] text-muted-foreground">
                      {descPorSku.get(sub.sku) ?? "sem descrição"}
                    </span>
                  </>
                ) : (
                  <span className="block text-[10px] text-muted-foreground">livre</span>
                )}
              </button>
              {sub && (
                <div className="mt-1 flex items-center justify-end">
                  <button
                    onClick={() => limpar(r, sub.sku)}
                    className="text-[9px] font-semibold text-destructive uppercase"
                  >
                    limpar
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
