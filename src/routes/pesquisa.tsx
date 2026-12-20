import { skusDaPosicao } from "@/lib/sku";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Boxes, Building2, ChevronDown, ChevronRight, SlidersHorizontal, Grid3X3, ImageOff, Loader2, Map as MapaIcone, MapPin, MoreVertical, Ruler, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SkeletonCards } from "@/components/SkeletonLista";
import { Input } from "@/components/ui/input";
import { enderecoCompleto, pesquisar, useApp } from "@/lib/store";
import { enderecoCurto, rotuloRua } from "@/lib/endereco";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buscar, criarIndice, normalizarTexto } from "@/lib/busca";
import { useDados } from "@/lib/dados-cache";
import { listarLayouts, subendereco, type LayoutInterno } from "@/lib/layout-interno";
import { carregarCaixas, rotuloValidade, estadoValidade, estaRetirada, type EspacoCaixa } from "@/lib/caixas";
import { useAuth } from "@/lib/auth";
import {
  carregarImagens,
  definirImagemManual,
  removerImagem,
  type ImagemProduto,
} from "@/lib/imagens";
import { alocacoesPorSku, type AlocacaoSgi } from "@/lib/sgi";
import {
  criarIndiceEnderecamentoDinamico,
  rotuloLocalizacaoDinamica,
  type LocalizacaoDinamica,
  type RackDinamico,
} from "@/lib/enderecamento-dinamico";
import { ouvirRacksDinamicosCloud } from "@/lib/enderecamento-dinamico-cloud";






type PesquisaSearch = { q?: string };

export const Route = createFileRoute("/pesquisa")({
  // um SKU só de números chega como number na URL: sempre tratar como texto
  validateSearch: (search: Record<string, unknown>): PesquisaSearch =>
    search["q"] == null || search["q"] === "" ? {} : { q: String(search["q"]) },

  head: () => ({
    meta: [
      { title: "Pesquisa de produtos — VD ROCCO LITORAL" },
      {
        name: "description",
        content: "Pesquise por código, descrição ou rack e vá direto até a posição do produto no mapa.",
      },
      { property: "og:title", content: "Pesquisa de produtos — VD ROCCO LITORAL" },
      { property: "og:description", content: "Encontre qualquer produto e sua posição física." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pesquisa,
});

type FiltroEndereco = "enderecados" | "sem";
type FiltroEstoque = "comestoque" | "semestoque";

function Pesquisa() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const produtos = useApp((s) => s.produtos);
  const posicoes = useApp((s) => s.posicoes);
  const materiais = useApp((s) => s.materiais);
  const carregandoMateriais = useApp((s) => s.carregandoMateriais);
  const admin = useAuth((s) => s.admin);
  const [termo, setTermo] = useState(q ?? "");
  const [produtoDetalhe, setProdutoDetalhe] = useState<string | null>(null);
  const [consulta, setConsulta] = useState(q ?? "");
  const [filtrosEndereco, setFiltrosEndereco] = useState<FiltroEndereco[]>([]);
  const [filtrosEstoque, setFiltrosEstoque] = useState<FiltroEstoque[]>([]);
  const [filtrarCaixas, setFiltrarCaixas] = useState(false);
  const [mostrarDuplicados, setMostrarDuplicados] = useState(false);
  /** Mais de uma rua pode ser combinada; dentro do grupo, os resultados usam OU. */
  const [ruasFiltro, setRuasFiltro] = useState<string[]>([]);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  /** Renderização incremental: evita montar centenas de cards de uma vez. */
  const [limite, setLimite] = useState(30);
  const [racksDinamicos, setRacksDinamicos] = useState<RackDinamico[]>([]);
  /** Troca de filtro pesado (rua/status) mostra skeleton imediatamente. */
  const [filtrando, iniciarFiltro] = useTransition();

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => ouvirRacksDinamicosCloud(setRacksDinamicos), []);

  const indiceDinamico = useMemo(
    () => criarIndiceEnderecamentoDinamico(racksDinamicos),
    [racksDinamicos],
  );

  // debounce: uma única passada de busca depois da pausa na digitação
  useEffect(() => {
    const t = setTimeout(() => setConsulta(termo), 300);
    return () => clearTimeout(t);
  }, [termo]);

  const digitando = termo.trim() !== consulta.trim();

  // Dados secundários com cache + dedupe + revalidação em segundo plano.
  const { dados: caixas, estado: estadoCaixas } = useDados<EspacoCaixa[]>(
    "caixas",
    () => carregarCaixas(),
    [],
  );
  const { dados: layouts } = useDados<LayoutInterno[]>("layouts", () => listarLayouts(), []);
  const { dados: imagens, recarregar: recarregarImagens } = useDados<Record<string, ImagemProduto>>(
    "imagens",
    () => carregarImagens(),
    {},
  );
  const { dados: sgi } = useDados<Map<string, AlocacaoSgi[]>>(
    "sgi",
    () => alocacoesPorSku(),
    new Map(),
  );




  /** Subendereços internos por SKU: Rua → Rack → Linha → Coluna → interno. */
  const internosPorSku = useMemo(() => {
    const m = new Map<string, { layout: LayoutInterno; sub: string }[]>();
    for (const l of layouts)
      for (const s of l.subposicoes) {
        const arr = m.get(s.sku) ?? [];
        arr.push({ layout: l, sub: s.id });
        m.set(s.sku, arr);
      }
    return m;
  }, [layouts]);

  /** Espaços de Caixas Fechadas por SKU (várias posições são legítimas). */
  const caixasPorSku = useMemo(() => {
    const m = new Map<string, EspacoCaixa[]>();
    for (const e of caixas) {
      if (!e.sku) continue;
      const arr = m.get(e.sku) ?? [];
      arr.push(e);
      m.set(e.sku, arr);
    }
    return m;
  }, [caixas]);

  /**
   * Sugestão FEFO por SKU:
   * 1) menor validade primeiro;
   * 2) em validades iguais, linha mais fácil (1 → 5);
   * 3) rack, coluna e slot como desempate estável.
   */
  const sugestoesFefoPorSku = useMemo(() => {
    const m = new Map<string, EspacoCaixa>();
    const compararFacilidade = (a: EspacoCaixa, b: EspacoCaixa) => {
      const validade = (a.validade ?? "").localeCompare(b.validade ?? "");
      if (validade !== 0) return validade;

      const linhaA = Number.parseInt(a.linha, 10);
      const linhaB = Number.parseInt(b.linha, 10);
      const ordemA = Number.isFinite(linhaA) ? linhaA : Number.MAX_SAFE_INTEGER;
      const ordemB = Number.isFinite(linhaB) ? linhaB : Number.MAX_SAFE_INTEGER;
      return (
        ordemA - ordemB ||
        a.rack.localeCompare(b.rack, "pt-BR", { numeric: true, sensitivity: "base" }) ||
        a.coluna.localeCompare(b.coluna, "pt-BR", { numeric: true, sensitivity: "base" }) ||
        a.slot - b.slot
      );
    };

    for (const e of caixas) {
      if (!e.sku || !e.validade || estaRetirada(e.status)) continue;
      const atual = m.get(e.sku);
      if (!atual || compararFacilidade(e, atual) < 0) m.set(e.sku, e);
    }
    return m;
  }, [caixas]);

  /**
   * DUPLICIDADE INDEVIDA — apenas da Linha de Separação: o mesmo SKU ocupando
   * mais de um endereço. Múltiplas posições de Caixas Fechadas são legítimas e
   * NÃO entram aqui (Caixas Fechadas tem base própria).
   */
  const duplicados = useMemo(() => {
    const m = new Map<string, typeof posicoes>();
    for (const p of posicoes) {
      for (const sku of skusDaPosicao(p.codigo)) {
        const arr = m.get(sku) ?? [];
        arr.push(p);
        m.set(sku, arr);
      }
    }
    const desc = new Map<string, string>();
    for (const p of produtos) if (p.descricao) desc.set(p.codigo, p.descricao);
    for (const x of materiais) desc.set(x.sku, x.descricao);
    const t = termo.trim().toLowerCase();
    return [...m.entries()]
      .filter(([, lista]) => lista.length > 1)
      .map(([codigo, lista]) => ({ codigo, descricao: desc.get(codigo) ?? "", posicoes: lista }))
      .filter(
        (d) =>
          !t ||
          d.codigo.includes(t) ||
          d.descricao.toLowerCase().includes(t) ||
          d.posicoes.some((p) => enderecoCompleto(p).toLowerCase().includes(t)),
      )
      .sort((a, b) => b.posicoes.length - a.posicoes.length || a.codigo.localeCompare(b.codigo));
  }, [posicoes, produtos, materiais, termo]);

  /**
   * Índice de pesquisa inteligente — construído uma vez por base carregada.
   * A descrição original da planilha NUNCA é alterada: o índice é interno.
   */
  const catalogo = useMemo(
    () => pesquisar("", produtos, posicoes, materiais),
    [produtos, posicoes, materiais],
  );

  const catalogoCompleto = useMemo(() => {
    const conhecidos = new Set(catalogo.map((r) => r.codigo));
    const extras = [...new Set([...internosPorSku.keys(), ...caixasPorSku.keys(), ...indiceDinamico.skus])]
      .filter((sku) => !conhecidos.has(sku))
      .map((sku) => ({
        codigo: sku,
        descricao: "",
        estoque: null,
        posicao: posicoes.find((p) => skusDaPosicao(p.codigo).includes(sku)) ?? null,
        naBaseGeral: false,
      }));
    return [...catalogo, ...extras];
  }, [catalogo, internosPorSku, caixasPorSku, indiceDinamico, posicoes]);

  const indice = useMemo(
    () =>
      criarIndice(
        catalogoCompleto.map((r) => ({
          codigo: r.codigo,
          descricao: r.descricao,
          extra: [
            r.posicao ? enderecoCompleto(r.posicao) : "",
            ...(internosPorSku.get(r.codigo) ?? []).map((e) => subendereco(e.layout, e.sub)),
            ...(caixasPorSku.get(r.codigo) ?? []).map((e) => `${e.endereco} ${rotuloValidade(e.validade)}`),
            ...(indiceDinamico.porSku.get(r.codigo) ?? []).map((e) =>
              `${e.rackNome} linha ${e.linha} coluna ${e.colunaRotulo} posição ${e.posicaoId}`,
            ),
            ...(sgi.get(r.codigo) ?? []).map((a) =>
              [a.endereco, a.rua, a.rack, a.nivel, a.posicao, a.situacao].filter(Boolean).join(" "),
            ),
          ].join(" "),
        })),
      ),
    [catalogoCompleto, internosPorSku, caixasPorSku, indiceDinamico, sgi],
  );

  const resultados = useMemo(() => {
    const porCodigo = new Map(catalogoCompleto.map((r) => [r.codigo, r]));
    const buscaExplicita = consulta.trim().length > 0;
    const algumFiltroAtivo =
      filtrosEndereco.length > 0 || filtrosEstoque.length > 0 || filtrarCaixas;
    const base = buscaExplicita
      ? // Na busca explícita o produto sem estoque APARECE (marcado como "Sem estoque").
        buscar(indice, consulta, 300)
          .map((a) => porCodigo.get(a.codigo))
          .filter((r): r is (typeof catalogoCompleto)[number] => !!r)
      : // Sem filtros, mantém a listagem padrão apenas com produtos em estoque.
        algumFiltroAtivo
          ? catalogoCompleto
          : catalogoCompleto.filter((r) => (r.estoque ?? 0) > 0);

    let filtrado = base;

    // Dentro de cada categoria, múltiplas opções usam OU.
    // Entre categorias diferentes, os critérios são combinados com E.
    if (filtrosEndereco.length) {
      filtrado = filtrado.filter((r) =>
        (filtrosEndereco.includes("enderecados") && !!r.posicao) ||
        (filtrosEndereco.includes("sem") && !r.posicao),
      );
      // Mantém a regra histórica: "Sem endereço" sozinho representa pendências
      // de produtos em estoque; ao combinar com estoque, vale o critério escolhido.
      if (filtrosEndereco.length === 1 && filtrosEndereco[0] === "sem" && !filtrosEstoque.length) {
        filtrado = filtrado.filter((r) => (r.estoque ?? 0) > 0);
      }
    }

    if (filtrosEstoque.length) {
      filtrado = filtrado.filter((r) =>
        (filtrosEstoque.includes("comestoque") && (r.estoque ?? 0) > 0) ||
        (filtrosEstoque.includes("semestoque") && (r.estoque ?? 0) <= 0),
      );
    }

    if (filtrarCaixas) {
      filtrado = filtrado.filter((r) => caixasPorSku.has(r.codigo));
    }

    // Múltiplas ruas selecionadas funcionam como alternativas (OU).
    const porRua = ruasFiltro.length
      ? filtrado.filter((r) =>
          ruasFiltro.some((rua) =>
            posicoes.some(
              (p) => p.estacao === rua && skusDaPosicao(p.codigo).includes(r.codigo),
            ),
          ),
        )
      : filtrado;

    // Prioriza produtos que o colaborador consegue localizar no estoque.
    // A relevância textual da busca continua preservada dentro de cada grupo.
    const temEndereco = (r: (typeof catalogoCompleto)[number]) =>
      !!r.posicao ||
      internosPorSku.has(r.codigo) ||
      caixasPorSku.has(r.codigo) ||
      indiceDinamico.porSku.has(r.codigo) ||
      sgi.has(r.codigo);

    const prioridade = (r: (typeof catalogoCompleto)[number]) => {
      const emEstoque = (r.estoque ?? 0) > 0;
      const enderecado = temEndereco(r);
      if (emEstoque && enderecado) return 0;
      if (emEstoque) return 1;
      if (enderecado) return 2;
      return 3;
    };

    // Correspondências exatas ficam acima das prioridades operacionais.
    // Assim, um SKU/descrição exatos não ficam escondidos por produtos com estoque.
    const consultaOriginal = consulta.trim();
    const consultaNormalizada = normalizarTexto(consultaOriginal);
    const consultaNumerica = consultaOriginal.replace(/\D/g, "");
    const consultaSku = /^\d{1,6}$/.test(consultaOriginal)
      ? consultaOriginal.padStart(5, "0").slice(-5)
      : "";

    const prioridadeExatidao = (r: (typeof catalogoCompleto)[number]) => {
      const codigoExato =
        (!!consultaSku && r.codigo === consultaSku) ||
        (!!consultaNumerica && r.codigo === consultaNumerica);
      const descricaoExata =
        !!consultaNormalizada &&
        normalizarTexto(r.descricao) === consultaNormalizada;
      return codigoExato || descricaoExata ? 0 : 1;
    };

    // Dentro de cada faixa, o sort estável preserva a relevância textual original.
    return [...porRua].sort(
      (a, b) =>
        prioridadeExatidao(a) - prioridadeExatidao(b) ||
        prioridade(a) - prioridade(b),
    );
  }, [
    consulta, indice, catalogoCompleto, filtrosEndereco, filtrosEstoque, filtrarCaixas, caixasPorSku, ruasFiltro, posicoes,
    internosPorSku, indiceDinamico, sgi,
  ]);

  // ao mudar consulta/filtros, volta ao primeiro bloco da lista
  useEffect(() => {
    setLimite(30);
  }, [consulta, filtrosEndereco, filtrosEstoque, filtrarCaixas, mostrarDuplicados, ruasFiltro]);

  const visiveis = useMemo(() => resultados.slice(0, limite), [resultados, limite]);

  /** Estados visuais: nunca deixar a área vazia sem explicação. */
  const carregandoLista =
    !pronto ||
    carregandoMateriais ||
    filtrando ||
    digitando ||
    (filtrarCaixas && estadoCaixas === "carregando");
  const atualizando = estadoCaixas === "atualizando";



  /** Todos os endereços do SKU na Linha de Separação (um SKU pode ter mais de um). */
  const posicoesPorSku = useMemo(() => {
    const m = new Map<string, typeof posicoes>();
    for (const p of posicoes)
      for (const sku of skusDaPosicao(p.codigo)) {
        const arr = m.get(sku) ?? [];
        arr.push(p);
        m.set(sku, arr);
      }
    return m;
  }, [posicoes]);

  /** Ruas existentes, derivadas da planilha ativa. */
  const ruas = useMemo(
    () => [...new Set(posicoes.map((p) => p.estacao).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "pt-BR", { numeric: true }),
    ),
    [posicoes],
  );

  const totalFiltrosAtivos =
    filtrosEndereco.length + filtrosEstoque.length +
    Number(filtrarCaixas) + Number(mostrarDuplicados) + ruasFiltro.length;

  const trocarImagem = async (sku: string) => {
    const url = window.prompt("URL da imagem do produto (deixe vazio para remover):", "");
    if (url === null) return;
    try {
      if (url.trim()) await definirImagemManual(sku, url.trim());
      else await removerImagem(sku);
      recarregarImagens();
      toast.success("Imagem atualizada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar a imagem");
    }
  };

  /** Envia uma foto da galeria/câmera: reduz, guarda no cache e reusa depois. */
  const imagemDaGaleria = async (sku: string, arquivo: File) => {
    try {
      const dataUrl = await reduzirImagem(arquivo);
      await definirImagemManual(sku, dataUrl);
      recarregarImagens();
      toast.success("Imagem salva na galeria do produto");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui usar essa imagem");
    }
  };






  return (
    <AppShell title="Pesquisa">
      <style>{`
        @keyframes pesquisa-controls-enter {
          from { opacity: 0; transform: translate3d(0, 30px, 0); }
          to { opacity: 1; transform: translate3d(0, 0, 0); }
        }
        .pesquisa-controls {
          animation: pesquisa-controls-enter 1450ms cubic-bezier(.16, 1, .3, 1) 120ms both;
          will-change: opacity, transform;
        }
        @keyframes catalog-product-rise {
          from { opacity: 0; transform: translate3d(0, 55px, 0); }
          to { opacity: 1; transform: translate3d(0, 0, 0); }
        }
        @supports (animation-timeline: view()) {
          .catalog-product-card {
            animation-name: catalog-product-rise;
            animation-duration: 1ms;
            animation-timing-function: linear;
            animation-fill-mode: both;
            animation-timeline: view();
            animation-range: entry 0% entry 75%;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .catalog-product-card { animation: none !important; transition: none !important; }
        }
      `}</style>
      <div className="pesquisa-controls mx-auto w-full max-w-3xl">
        <div className="relative mx-auto w-full max-w-xl">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Buscar por SKU, descrição, código, rua ou rack..."
            className="h-10 rounded-none border-border/80 bg-card pl-10 text-[13px] shadow-[0_1px_3px_rgba(15,35,65,0.04)] transition-all duration-300 focus-visible:ring-2 focus-visible:ring-primary/20"
          />
        </div>

      <section className="mx-auto mt-3 w-full max-w-2xl">
        <div className="flex min-h-10 items-center gap-2">
          <button
            type="button"
            onClick={() => setMostrarFiltros((atual) => !atual)}
            aria-expanded={mostrarFiltros}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors",
              mostrarFiltros || totalFiltrosAtivos > 0
                ? "border-primary/25 bg-primary/[0.06] text-primary"
                : "border-border/70 bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
            )}
          >
            <SlidersHorizontal className="size-3.5" />
            <span>Filtros</span>
            {totalFiltrosAtivos > 0 && (
              <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">
                {totalFiltrosAtivos}
              </span>
            )}
            <ChevronDown className={cn("size-3.5 transition-transform", mostrarFiltros && "rotate-180")} />
          </button>
          {totalFiltrosAtivos > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              {filtrosEndereco.map((f) => (
                <span key={f} className="rounded-md bg-primary/8 px-2 py-1 text-[10px] font-medium text-primary">
                  {f === "enderecados" ? "Endereçados" : "Sem endereço"}
                </span>
              ))}
              {filtrosEstoque.map((f) => (
                <span key={f} className="rounded-md bg-primary/8 px-2 py-1 text-[10px] font-medium text-primary">
                  {f === "comestoque" ? "Em estoque" : "Sem estoque"}
                </span>
              ))}
              {filtrarCaixas && <span className="rounded-md bg-primary/8 px-2 py-1 text-[10px] font-medium text-primary">Caixas fechadas</span>}
              {mostrarDuplicados && <span className="rounded-md bg-primary/8 px-2 py-1 text-[10px] font-medium text-primary">Duplicados</span>}
              {ruasFiltro.map((r) => (
                <span key={r} className="rounded-md bg-primary/8 px-2 py-1 text-[10px] font-medium text-primary">{rotuloRua(r)}</span>
              ))}
            </div>
          ) : (
            <span className="truncate text-[11px] text-muted-foreground">Refine os resultados por endereço, estoque, armazenamento ou rua</span>
          )}
          {totalFiltrosAtivos > 0 && (
            <button
              type="button"
              onClick={() => iniciarFiltro(() => {
                setFiltrosEndereco([]);
                setFiltrosEstoque([]);
                setFiltrarCaixas(false);
                setMostrarDuplicados(false);
                setRuasFiltro([]);
              })}
              className="shrink-0 px-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-primary"
            >
              Limpar
            </button>
          )}
        </div>

        {mostrarFiltros && (
          <div className="mt-2 rounded-xl border border-border/70 bg-card p-3 shadow-[0_2px_8px_rgba(15,35,65,0.025)]">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="mb-1.5 text-[9px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Endereçamento</p>
                <div className="flex flex-wrap gap-1.5">
                  {([["enderecados", "Endereçados"], ["sem", "Sem endereço"]] as const).map(([value, label]) => {
                    const ativo = filtrosEndereco.includes(value);
                    return (
                      <button key={value} onClick={() => iniciarFiltro(() => {
                        setMostrarDuplicados(false);
                        setFiltrosEndereco((atual) => ativo ? atual.filter((x) => x !== value) : [...atual, value]);
                      })} aria-pressed={ativo}
                        className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-semibold transition-colors", ativo ? "border-primary/35 bg-primary/10 text-primary" : "border-border/70 bg-background text-muted-foreground hover:bg-muted")}
                      >{label}</button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[9px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Estoque</p>
                <div className="flex flex-wrap gap-1.5">
                  {([["comestoque", "Em estoque"], ["semestoque", "Sem estoque"]] as const).map(([value, label]) => {
                    const ativo = filtrosEstoque.includes(value);
                    return (
                      <button key={value} onClick={() => iniciarFiltro(() => {
                        setMostrarDuplicados(false);
                        setFiltrosEstoque((atual) => ativo ? atual.filter((x) => x !== value) : [...atual, value]);
                      })} aria-pressed={ativo}
                        className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-semibold transition-colors", ativo ? "border-primary/35 bg-primary/10 text-primary" : "border-border/70 bg-background text-muted-foreground hover:bg-muted")}
                      >{label}</button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[9px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Armazenamento e análise</p>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => iniciarFiltro(() => { setMostrarDuplicados(false); setFiltrarCaixas((atual) => !atual); })}
                    aria-pressed={filtrarCaixas}
                    className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-semibold transition-colors", filtrarCaixas ? "border-primary/35 bg-primary/10 text-primary" : "border-border/70 bg-background text-muted-foreground hover:bg-muted")}
                  >Caixas fechadas</button>
                  <button onClick={() => iniciarFiltro(() => {
                    const novo = !mostrarDuplicados;
                    setMostrarDuplicados(novo);
                    if (novo) {
                      setFiltrosEndereco([]);
                      setFiltrosEstoque([]);
                      setFiltrarCaixas(false);
                      setRuasFiltro([]);
                    }
                  })} aria-pressed={mostrarDuplicados}
                    className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-semibold transition-colors", mostrarDuplicados ? "border-primary/35 bg-primary/10 text-primary" : "border-border/70 bg-background text-muted-foreground hover:bg-muted")}
                  >Endereços duplicados</button>
                </div>
              </div>
            </div>

            {ruas.length > 0 && (
              <div className="mt-3 border-t border-border/60 pt-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[9px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Ruas</p>
                  <span className="text-[10px] text-muted-foreground">{ruasFiltro.length ? `${ruasFiltro.length} selecionada(s)` : "Todas as ruas"}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ruas.map((r) => {
                    const ativo = ruasFiltro.includes(r);
                    return (
                      <button key={r} onClick={() => iniciarFiltro(() => {
                        setMostrarDuplicados(false);
                        setRuasFiltro((atual) => ativo ? atual.filter((x) => x !== r) : [...atual, r]);
                      })} aria-pressed={ativo}
                        className={cn("rounded-md border px-2.5 py-1.5 text-[10px] font-semibold uppercase transition-colors", ativo ? "border-primary/35 bg-primary/10 text-primary" : "border-border/70 bg-background text-muted-foreground hover:bg-muted")}
                      >{rotuloRua(r)}</button>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="mt-3 text-[10px] text-muted-foreground">
              Você pode combinar opções da mesma categoria e refinar por categorias diferentes.
            </p>
          </div>
        )}
      </section>
      </div>

            {mostrarDuplicados ? (
        <>
          <p className="mt-4 text-sm font-semibold text-muted-foreground">
            {duplicados.length} SKU(s) com mais de um endereço na Linha de Separação
          </p>
          <ul className="mt-2 space-y-3">
            {duplicados.map((d) => (
              <li key={d.codigo} className="rounded-2xl bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-base font-bold tracking-wide text-foreground sm:text-lg">{d.codigo}</span>
                  <span className="rounded-full bg-warning/15 px-2.5 py-1 text-[10px] font-bold text-warning uppercase">
                    {d.posicoes.length} endereços
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {d.descricao || "Produto sem descrição"}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {d.posicoes.map((p) => (
                    <li key={p.id}>
                      <button
                        onClick={() =>
                          navigate({ to: "/mapa", search: { pos: p.id } })
                        }
                        className="flex w-full items-center gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-left text-xs font-semibold hover:bg-muted"
                      >
                        <MapPin className="size-3.5 text-primary" /> {enderecoCurto(p)}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            {!duplicados.length && (
              <li className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                Nenhuma duplicidade encontrada na Linha de Separação.
              </li>
            )}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-4 mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            {carregandoLista ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {filtrando && ruasFiltro.length
                  ? `Carregando ${ruasFiltro.map(rotuloRua).join(", ")}...`
                  : digitando
                    ? "Pesquisando..."
                    : "Carregando produtos..."}
              </>
            ) : (
              <>
                {resultados.length === 1
                  ? "1 produto encontrado"
                  : `${resultados.length} produtos encontrados`}
                {atualizando && <Loader2 className="size-3 animate-spin opacity-60" />}
              </>
            )}
          </p>

          {carregandoLista ? (
            <SkeletonCards />
          ) : (
          <ul className="catalog-product-grid grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visiveis.map((r) => {
              const internos = internosPorSku.get(r.codigo) ?? [];
              const espacosCaixas = caixasPorSku.get(r.codigo) ?? [];
              const sugestaoFefo = sugestoesFefoPorSku.get(r.codigo) ?? null;
              const img = imagens[r.codigo];
              const alocacoes = sgi.get(r.codigo) ?? [];
              const enderecosDoSku = posicoesPorSku.get(r.codigo) ?? (r.posicao ? [r.posicao] : []);
              const enderecosDinamicos = indiceDinamico.porSku.get(r.codigo) ?? [];
              const caixasDisponiveis = espacosCaixas.filter((e) => !estaRetirada(e.status));
              const caixasRetiradas = espacosCaixas.filter((e) => estaRetirada(e.status));
              const grupos = agruparPorEndereco(caixasDisponiveis);
              return (
<li
                    key={r.codigo}
                    className="catalog-product-card group relative flex h-full min-w-0 flex-col overflow-hidden border border-border/70 bg-card p-3 shadow-[0_2px_12px_rgba(25,45,75,0.045)] transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_10px_28px_rgba(25,45,75,0.10)]"
                  >
                    <div className="flex min-w-0 flex-col gap-2">
                      {/* Foto em destaque no formato de catálogo */}
                      <div className="relative flex min-w-0 flex-col gap-3">
                        <button type="button" onClick={() => setProdutoDetalhe(r.codigo)} aria-label={`Ver detalhes do produto ${r.codigo}`} className="group/image relative block aspect-[4/3] w-full overflow-hidden bg-white p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                          {img?.urlImagem ? (
                            <img src={img.urlImagem} alt={`Foto do produto ${r.codigo}`} loading="lazy" decoding="async" className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                          ) : <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted/30 text-muted-foreground/45"><ImageOff className="size-12" aria-hidden /><span className="text-[10px] font-medium uppercase tracking-wider">Imagem indisponível</span></div>}
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="font-mono text-xl font-extrabold leading-none tracking-wide text-foreground">{r.codigo}</p>
                            {r.estoque != null && (
                              <span className={cn("inline-flex items-center px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide", r.estoque > 0 ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
                                {r.estoque > 0 ? `✓ Em estoque · ${r.estoque.toLocaleString("pt-BR")} un.` : "× Sem estoque"}
                              </span>
                            )}
                          </div>
                          {(() => {
                            const unidades = materiais.find((material) => material.sku === r.codigo)?.unidades_por_caixa;
                            return unidades ? <p className="mt-1 text-[11px] font-semibold text-primary">📦 {unidades.toLocaleString("pt-BR")} unidades por caixa</p> : null;
                          })()}
<p className="mt-1.5 line-clamp-2 text-sm leading-snug text-muted-foreground">
                            {r.naBaseGeral ? r.descricao || "Produto sem descrição" : "SKU não encontrado na Base Geral"}
                          </p>
                        </div>
                        {admin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button aria-label="Ações do produto" className="absolute right-2 top-2 z-10 shrink-0 border border-black/10 bg-white/95 p-2 text-slate-700 backdrop-blur hover:bg-white"><MoreVertical className="size-4" /></button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              {enderecosDoSku[0] && (
                                <DropdownMenuItem onSelect={() => navigate({ to: "/mapa", search: { pos: enderecosDoSku[0]!.id } })}>Abrir no mapa</DropdownMenuItem>
                              )}
                              <DropdownMenuItem onSelect={() => navigate({ to: "/mapa", search: {} })}>Editar endereço / bipar</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onSelect={() => void trocarImagem(r.codigo)}>{img?.urlImagem ? "Trocar/remover imagem" : "Definir imagem"}</DropdownMenuItem>
                              <DropdownMenuItem onSelect={(e: Event) => { e.preventDefault(); document.getElementById(`galeria-${r.codigo}`)?.click(); }}>Enviar da galeria</DropdownMenuItem>
                              {img?.urlPagina && <DropdownMenuItem asChild><a href={img.urlPagina} target="_blank" rel="noreferrer">Ver fonte {img.fonte ? `(${img.fonte})` : ""}</a></DropdownMenuItem>}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>

                      {admin && (
                        <input
                          id={`galeria-${r.codigo}`}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void imagemDaGaleria(r.codigo, f);
                          }}
                        />
                      )}

                      {/* ENDEREÇO OFICIAL — uma única representação, clicável */}
                      {enderecosDoSku.length ? (
                        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 bg-muted/35 px-2.5 py-2">
                          <MapPin className="size-3.5 shrink-0 text-primary" />
                          {enderecosDoSku.map((p) => (
                            <button
                              key={p.id}
                              onClick={() => navigate({ to: "/mapa", search: { pos: p.id } })}
                              className="min-w-0 text-left text-xs font-semibold text-foreground transition-colors hover:text-primary"
                              title="Abrir endereço no mapa"
                            >
                              <span className="font-extrabold tracking-wide text-primary">{rotuloRua(p.estacao).toUpperCase()}</span> <span className="text-muted-foreground/70">›</span> <span className="font-medium text-foreground/85">RACK {String(p.rack).padStart(2, "0")}</span> <span className="text-muted-foreground/70">›</span> <span className="font-medium text-foreground/85">LINHA {p.linha}</span> <span className="text-muted-foreground/70">›</span> <span className="font-medium text-foreground/85">COLUNA {String(p.coluna).toUpperCase()}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">Sem endereço oficial.</p>
                      )}

                      {sugestaoFefo && (
                        <div className="fefo-suggestion mt-1 min-w-0 border-l-2 border-success/50 bg-success/[0.035] px-2.5 py-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="fefo-eyebrow text-[9px] font-extrabold uppercase tracking-[0.13em] text-success">Sugestão de retirada · FEFO + facilidade</p>
                              <p className="mt-1 text-sm font-extrabold tracking-tight text-foreground">
                                RACK {String(sugestaoFefo.rack).replace(/^RACK\s*/i, "").padStart(1, "0")} - LINHA {sugestaoFefo.linha} - COLUNA {String(sugestaoFefo.coluna).toUpperCase()}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">Validade mais próxima: {rotuloValidade(sugestaoFefo.validade)}</p>
                              <p className="mt-0.5 text-[10px] text-muted-foreground">Em validades iguais, prioriza a linha mais fácil (1 → 5).</p>
                            </div>
                            <button
                              onClick={() => navigate({ to: "/caixas-fechadas", search: { endereco: sugestaoFefo.endereco, sku: r.codigo, edicao: true } })}
                              className="fefo-action mt-2 inline-flex min-h-9 items-center justify-center border border-success/35 bg-success/5 px-3.5 py-2 text-xs font-bold text-success transition-colors hover:bg-success/10"
                            >
                              Abrir posição
                            </button>
                          </div>
                        </div>
                      )}

                      {!!enderecosDinamicos.length && (
                        <ListaDinamica
                          itens={enderecosDinamicos}
                          onAbrir={(localizacao) =>
                            navigate({
                              to: "/enderecamento-dinamico",
                              search: { rack: localizacao.rackId, pos: localizacao.posicaoId },
                            })
                          }
                        />
                      )}

                      {/* AÇÕES + STATUS + CAIXA FECHADA + SGI + LAYOUT INTERNO */}
                      <div className="mt-3 flex min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 gap-y-1.5 border-t border-border/50 pt-3">
                        {enderecosDoSku[0] ? (
                          <button
                            onClick={() =>
                              navigate({
                                to: "/mapa",
                                search: {
                                  pos: enderecosDoSku[0]!.id,
                                },
                              })
                            }
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/5"
                          >
                            <MapaIcone className="size-3.5" /> Abrir no mapa
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              navigate({ to: "/mapa", search: {} })
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/5"
                          >
                            <MapPin className="size-3.5" /> Endereçar
                          </button>
                        )}

                        {estadoCaixas === "carregando" ? (
                          <span className="text-[10px] text-muted-foreground">Verificando caixas fechadas…</span>
                        ) : espacosCaixas.length === 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-destructive">
                            <Boxes className="size-3.5" /> Não contém caixa
                          </span>
                        ) : (
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                            {!!grupos.length && (
                              <>
                                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-success">
                                  <Boxes className="size-3.5" /> Caixas disponíveis
                                </span>
                                <span className="inline-flex items-center rounded-md bg-success/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-success">
                                  {caixasDisponiveis.length} CX NO TOTAL
                                </span>
                                {grupos.map((g) => (
                                  <button
                                    key={g.endereco}
                                    onClick={() =>
                                      navigate({
                                        to: "/caixas-fechadas",
                                        search: { endereco: g.endereco, sku: r.codigo, edicao: true },
                                      })
                                    }
                                    className="group inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/[0.045] px-2.5 py-1 text-[11px] font-bold text-primary shadow-sm transition-all hover:border-primary/50 hover:bg-primary/10 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:translate-y-px"
                                    title={`Abrir caixas fechadas no endereço ${g.endereco}`}
                                    aria-label={`Abrir caixa fechada no endereço ${g.endereco}, ${g.espacos.length} caixas`}
                                  >
                                    <Boxes className="size-3.5 shrink-0 transition-transform group-hover:scale-110" />
                                    <span className="truncate">{g.endereco}</span>
                                    <span className="rounded bg-primary/10 px-1 py-0.5 text-[9px] font-extrabold">{g.espacos.length} CX</span>
                                    <ChevronRight className="size-3 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5" />
                                  </button>
                                ))}
                              </>
                            )}
                            {!!caixasRetiradas.length && (
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-destructive">
                                <Boxes className="size-3.5" />
                                {grupos.length ? `${caixasRetiradas.length} caixa(s) retirada(s)` : `Caixa retirada · ${caixasRetiradas.length} CX`}
                              </span>
                            )}
                          </div>
                        )}

                        {!!internos.length && (
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">
                              Separação
                            </span>
                            {internos.map(({ layout, sub }) => (
                              <button
                                key={`${layout.id}-${sub}`}
                                onClick={() =>
                                  navigate({
                                    to: "/layout-interno",
                                    search: { pos: layout.posicaoId },
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium hover:bg-muted"
                              >
                                <Grid3X3 className="size-3 shrink-0 text-primary" />
                                <span className="truncate">{subendereco(layout, sub)}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {!!alocacoes.length && (
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <span className="text-[10px] font-bold uppercase text-muted-foreground">
                              SGI
                            </span>
                            {alocacoes.slice(0, 1).map((a) => (
                              <span
                                key={`${a.sku}-${a.endereco}`}
                                className="truncate text-[10px] text-muted-foreground"
                              >
                                {a.endereco ||
                                  [a.rua, a.rack, a.nivel, a.posicao].filter(Boolean).join("-")}
                                {a.situacao ? ` · ${a.situacao}` : ""}
                              </span>
                            ))}
                            {alocacoes.length > 1 && (
                              <span className="text-[10px] text-muted-foreground">
                                +{alocacoes.length - 1}
                              </span>
                            )}
                          </div>
                        )}

                        <span
                          className={cn(
                            "ml-auto rounded-full px-2 py-1 text-[9px] font-extrabold uppercase tracking-wide",
                            enderecosDoSku.length || enderecosDinamicos.length ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
                          )}
                        >
                          {enderecosDoSku.length || enderecosDinamicos.length ? "✓ Endereçado" : "Sem endereço"}
                        </span>
                      </div>
                    </div>
                    <Dialog open={produtoDetalhe === r.codigo} onOpenChange={(open) => setProdutoDetalhe(open ? r.codigo : null)}>
                      <DialogContent className="max-h-[92vh] w-[min(1100px,96vw)] max-w-none overflow-hidden rounded-none border-0 p-0 sm:rounded-none">
                        <div className="grid max-h-[92vh] grid-cols-1 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
                          <div className="relative flex min-h-[300px] items-center justify-center bg-white p-6 md:min-h-[620px] md:p-10">
                            {img?.urlImagem ? (
                              <img src={img.urlImagem} alt={`Foto ampliada do produto ${r.codigo}`} className="max-h-[72vh] w-full object-contain" />
                            ) : (
                              <div className="flex flex-col items-center gap-3 text-muted-foreground/50">
                                <ImageOff className="size-16" />
                                <span className="text-xs font-semibold uppercase tracking-widest">Imagem indisponível</span>
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 overflow-y-auto border-t border-border bg-card p-6 md:border-l md:border-t-0 md:p-8">
                            <DialogHeader className="space-y-3 text-left">
                              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Ficha do produto</p>
                              <DialogTitle className="font-mono text-3xl font-extrabold tracking-tight">{r.codigo}</DialogTitle>
                              <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                                {r.naBaseGeral ? r.descricao || "Produto sem descrição cadastrada." : "Produto não encontrado na Base Geral."}
                              </DialogDescription>
                            </DialogHeader>
                            <div className="mt-7 grid grid-cols-2 gap-x-5 gap-y-6 border-y border-border py-5">
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Estoque no sistema</p>
                                <p className={cn("mt-1 text-xl font-bold tabular-nums", r.estoque != null && r.estoque > 0 ? "text-success" : "text-destructive")}>{r.estoque != null ? `${r.estoque.toLocaleString("pt-BR")} un.` : "Não informado"}</p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Situação de endereço</p>
                                <p className="mt-1 text-sm font-semibold">{enderecosDoSku.length || enderecosDinamicos.length ? "Endereçado" : "Sem endereço"}</p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Caixas fechadas</p>
                                <p className="mt-1 text-xl font-bold tabular-nums">{espacosCaixas.length} <span className="text-xs font-medium text-muted-foreground">registradas</span></p>
                                <p className="mt-1 text-xs text-muted-foreground">{caixasDisponiveis.length} disponíveis · {caixasRetiradas.length} retiradas</p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Separação interna</p>
                                <p className="mt-1 text-xl font-bold tabular-nums">{internos.length} <span className="text-xs font-medium text-muted-foreground">posições</span></p>
                              </div>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Quantidade por caixa</p>
                              <p className="mt-1 text-xl font-bold tabular-nums">
                                {(() => {
                                  const unidadesPorCaixa = materiais.find((material) => material.sku === r.codigo)?.unidades_por_caixa;
                                  return unidadesPorCaixa ? unidadesPorCaixa.toLocaleString("pt-BR") : "Não informado";
                                })()}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">unidades por caixa</p>
                            </div>
                            <section className="mt-6">
                              <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Endereços oficiais</h3>
                              {enderecosDoSku.length ? (
                                <div className="mt-3 space-y-2">
                                  {enderecosDoSku.map((p) => (
                                    <button key={p.id} onClick={() => { setProdutoDetalhe(null); navigate({ to: "/mapa", search: { pos: p.id } }); }} className="flex w-full items-center justify-between border border-border px-3 py-3 text-left text-xs transition-colors hover:border-primary/50 hover:bg-primary/[0.03]">
                                      <span className="font-semibold">{rotuloRua(p.estacao).toUpperCase()} · RACK {String(p.rack).padStart(2, "0")} · LINHA {p.linha} · COLUNA {String(p.coluna).toUpperCase()}</span>
                                      <ChevronRight className="ml-2 size-4 shrink-0 text-primary" />
                                    </button>
                                  ))}
                                </div>
                              ) : <p className="mt-2 text-sm text-muted-foreground">Nenhum endereço oficial cadastrado.</p>}
                            </section>
                            {sugestaoFefo && (
                              <section className="mt-6 border-l-2 border-success/60 bg-success/[0.04] px-4 py-3">
                                <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-success">Sugestão de retirada · FEFO</h3>
                                <p className="mt-1 text-sm font-bold">RACK {sugestaoFefo.rack} · LINHA {sugestaoFefo.linha} · COLUNA {String(sugestaoFefo.coluna).toUpperCase()}</p>
                                <p className="mt-1 text-xs text-muted-foreground">Validade mais próxima: {rotuloValidade(sugestaoFefo.validade)}</p>
                                <button onClick={() => { setProdutoDetalhe(null); navigate({ to: "/caixas-fechadas", search: { endereco: sugestaoFefo.endereco, sku: r.codigo, edicao: true } }); }} className="mt-3 text-xs font-bold text-success underline-offset-4 hover:underline">Abrir posição sugerida</button>
                              </section>
                            )}
                            {!!grupos.length && (
                              <section className="mt-6">
                                <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Caixas disponíveis por endereço</h3>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {grupos.map((g) => <button key={g.endereco} onClick={() => { setProdutoDetalhe(null); navigate({ to: "/caixas-fechadas", search: { endereco: g.endereco, sku: r.codigo, edicao: true } }); }} className="border border-border px-3 py-2 text-xs font-semibold hover:border-primary/50">{g.endereco} · {g.espacos.length} CX</button>)}
                                </div>
                              </section>
                            )}
                            {!!enderecosDinamicos.length && (
                              <section className="mt-6">
                                <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Endereçamento dinâmico</h3>
                                <div className="mt-2 space-y-1 text-xs text-muted-foreground">{enderecosDinamicos.map((localizacao, i) => <p key={localizacao.posicaoId ?? i}>{rotuloLocalizacaoDinamica(localizacao)}</p>)}</div>
                              </section>
                            )}
                            {!!internos.length && (
                              <section className="mt-6">
                                <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Posições de separação</h3>
                                <div className="mt-2 flex flex-wrap gap-2">{internos.map(({ layout, sub }) => <button key={`${layout.id}-${sub}`} onClick={() => { setProdutoDetalhe(null); navigate({ to: "/layout-interno", search: { pos: layout.posicaoId } }); }} className="border border-border px-3 py-2 text-xs hover:border-primary/50">{subendereco(layout, sub)}</button>)}</div>
                              </section>
                            )}
                            {!!alocacoes.length && (
                              <section className="mt-6">
                                <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">Referência SGI</h3>
                                <div className="mt-2 space-y-1 text-xs text-muted-foreground">{alocacoes.map((a, i) => <p key={`${a.sku}-${a.endereco}-${i}`}>{a.endereco || [a.rua, a.rack, a.nivel, a.posicao].filter(Boolean).join("-")}{a.situacao ? ` · ${a.situacao}` : ""}</p>)}</div>
                              </section>
                            )}
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </li>
              );
            })}
            {!resultados.length && (
              <li className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                Nenhum produto encontrado.
              </li>
            )}
            {resultados.length > visiveis.length && (
              <li>
                <button
                  onClick={() => setLimite((n) => n + 30)}
                  className="w-full rounded-2xl border border-dashed border-border py-3 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Carregar mais ({resultados.length - visiveis.length} restantes)
                </button>
              </li>
            )}
          </ul>
          )}
        </>

      )}
    </AppShell>
  );
}

/** Pequeno bloco da localização: [RUA 01] › [RACK 12] */
function Etiqueta({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-lg bg-card px-2.5 py-1 text-xs font-bold tracking-tight text-foreground shadow-sm">
      {children}
    </span>
  );
}

function Seta() {
  return <span className="text-xs text-muted-foreground">›</span>;
}


/** Agrupa os espaços de Caixas Fechadas por endereço (RACK1-4A — 4 cxs). */
function agruparPorEndereco(espacos: EspacoCaixa[]) {
  const mapa = new Map<string, EspacoCaixa[]>();
  for (const e of espacos) {
    const arr = mapa.get(e.endereco) ?? [];
    arr.push(e);
    mapa.set(e.endereco, arr);
  }
  const peso = { vencido: 0, critico: 1, atencao: 2, ok: 3 } as const;
  return [...mapa.entries()]
    .map(([endereco, lista]) => {
      const ordenada = [...lista].sort((a, b) => a.slot - b.slot);
      const estados = ordenada
        .map((e) => estadoValidade(e.validade))
        .filter((s): s is NonNullable<ReturnType<typeof estadoValidade>> => !!s)
        .sort((a, b) => peso[a] - peso[b]);
      return {
        endereco,
        espacos: ordenada,
        pior: estados[0] ?? null,
        validades: [...new Set(ordenada.map((e) => rotuloValidade(e.validade)).filter(Boolean))],
      };
    })
    .sort((a, b) => a.endereco.localeCompare(b.endereco, "pt-BR", { numeric: true }));
}

/** Reduz uma foto da galeria para um data URL leve, guardado no cache do SKU. */
function reduzirImagem(arquivo: File, lado = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("Não consegui ler o arquivo"));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Arquivo de imagem inválido"));
      img.onload = () => {
        const escala = Math.min(1, lado / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Navegador não suporta redimensionar imagens"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(leitor.result);
    };
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Endereços dinâmicos do SKU. Com poucos endereços mostra tudo; com muitos,
 * mostra só o resumo e expande ao toque, para o card não virar uma lista enorme.
 */
function ListaDinamica({
  itens,
  onAbrir,
}: {
  itens: LocalizacaoDinamica[];
  onAbrir: (localizacao: LocalizacaoDinamica) => void;
}) {
  const LIMITE = 3;
  const muitos = itens.length > LIMITE;
  const [aberto, setAberto] = useState(false);
  const visiveis = muitos && !aberto ? [] : itens;

  return (
    <div className="mt-2 border-t border-border/60 pt-2">
      {muitos ? (
        <button
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className="mb-1 flex w-full items-center gap-1 text-[9px] font-bold text-primary uppercase"
        >
          <Ruler className="size-3" /> Endereçamento dinâmico — {itens.length} endereços
          <ChevronDown className={cn("size-3 transition-transform", aberto && "rotate-180")} />
        </button>
      ) : (
        <p className="mb-1 flex items-center gap-1 text-[9px] font-bold text-primary uppercase">
          <Ruler className="size-3" /> Endereçamento dinâmico
        </p>
      )}
      {!!visiveis.length && (
        <div className="flex flex-col items-start gap-1">
          {visiveis.map((localizacao) => (
            <button
              key={`${localizacao.rackId}-${localizacao.posicaoId}`}
              onClick={() => onAbrir(localizacao)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-primary/5 px-2 py-1 text-left text-[11px] font-semibold text-primary hover:bg-primary/10"
            >
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{rotuloLocalizacaoDinamica(localizacao)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
