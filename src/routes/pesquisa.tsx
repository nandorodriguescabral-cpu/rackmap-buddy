import { skusDaPosicao } from "@/lib/sku";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Boxes, Building2, ChevronDown, Grid3X3, ImageOff, Loader2, Map as MapaIcone, MapPin, MoreVertical, Ruler, Search } from "lucide-react";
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
import { buscar, criarIndice } from "@/lib/busca";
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

type Filtro =
  | "todos"
  | "enderecados"
  | "sem"
  | "comestoque"
  | "semestoque"
  | "duplicados"
  | "caixas";

function Pesquisa() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const { pronto, carregar, produtos, posicoes, materiais, carregandoMateriais } = useApp();
  const admin = useAuth((s) => s.admin);
  const [termo, setTermo] = useState(q ?? "");
  const [consulta, setConsulta] = useState(q ?? "");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  /** Filtro rápido por Rua (combina com todos os outros). "" = todas. */
  const [ruaFiltro, setRuaFiltro] = useState("");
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

  /** Sugestão FEFO por SKU: primeira caixa disponível com validade cadastrada. */
  const sugestoesFefoPorSku = useMemo(() => {
    const m = new Map<string, EspacoCaixa>();
    for (const e of caixas) {
      if (!e.sku || !e.validade || estaRetirada(e.status)) continue;
      const atual = m.get(e.sku);
      if (!atual || (e.validade ?? "").localeCompare(atual.validade ?? "") < 0) {
        m.set(e.sku, e);
      }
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
    const base = buscaExplicita
      ? // Na busca explícita o produto sem estoque APARECE (marcado como "Sem estoque").
        buscar(indice, consulta, 300)
          .map((a) => porCodigo.get(a.codigo))
          .filter((r): r is (typeof catalogoCompleto)[number] => !!r)
      : // Listagem padrão: só produtos com estoque (os demais continuam na base).
        filtro === "todos"
        ? catalogoCompleto.filter((r) => (r.estoque ?? 0) > 0)
        : catalogoCompleto;

    const filtrado =
      filtro === "todos"
        ? base
        : filtro === "sem"
          ? // "Sem endereço" = EM ESTOQUE + SEM ENDEREÇO (produto sem estoque não é pendência)
            base.filter((r) => (r.estoque ?? 0) > 0 && !r.posicao)
          : filtro === "enderecados"
            ? base.filter((r) => !!r.posicao)
            : filtro === "caixas"
              ? base.filter((r) => caixasPorSku.has(r.codigo))
              : filtro === "comestoque"
                ? base.filter((r) => (r.estoque ?? 0) > 0)
                : base.filter((r) => (r.estoque ?? 0) <= 0);

    // Filtro por Rua: apenas apresentação — nenhum dado é alterado.
    const porRua = ruaFiltro
      ? filtrado.filter((r) =>
          posicoes.some(
            (p) => p.estacao === ruaFiltro && skusDaPosicao(p.codigo).includes(r.codigo),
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

    // sort é estável: em cada faixa mantém a ordem de relevância calculada
    // pelo mecanismo de busca inteligente.
    return [...porRua].sort((a, b) => prioridade(a) - prioridade(b));
  }, [
    consulta, indice, catalogoCompleto, filtro, caixasPorSku, ruaFiltro, posicoes,
    internosPorSku, indiceDinamico, sgi,
  ]);

  // ao mudar consulta/filtros, volta ao primeiro bloco da lista
  useEffect(() => {
    setLimite(30);
  }, [consulta, filtro, ruaFiltro]);

  const visiveis = useMemo(() => resultados.slice(0, limite), [resultados, limite]);

  /** Estados visuais: nunca deixar a área vazia sem explicação. */
  const carregandoLista =
    !pronto ||
    carregandoMateriais ||
    filtrando ||
    digitando ||
    (filtro === "caixas" && estadoCaixas === "carregando");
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
      <div className="relative">
        <Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar por SKU, descrição, código, rua ou rack..."
          className="h-12 rounded-xl border-border/80 bg-card pl-11 text-sm shadow-[0_1px_3px_rgba(15,35,65,0.04)] focus-visible:ring-2 focus-visible:ring-primary/20"
        />
      </div>

      <p className="mt-2 px-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
        Status
      </p>
      <div className="mt-1 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["todos", "Todos"],
            ["enderecados", "Endereçados"],
            ["sem", "Sem endereço"],
            ["comestoque", "Em estoque"],
            ["semestoque", "Sem estoque"],
            ["duplicados", "Endereços duplicados"],
            ["caixas", "Caixas Fechadas"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => iniciarFiltro(() => setFiltro(v))}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors",
              filtro === v
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {ruas.length > 0 && (
        <>
          <p className="mt-3 px-1 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
            Rua
          </p>
          <div className="mt-1 flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => iniciarFiltro(() => setRuaFiltro(""))}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors",
                !ruaFiltro
                  ? "bg-primary/15 text-primary"
                  : "bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              Todas
            </button>
            {ruas.map((r) => (
              <button
                key={r}
                onClick={() => iniciarFiltro(() => setRuaFiltro(ruaFiltro === r ? "" : r))}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold uppercase transition-colors",
                  ruaFiltro === r
                    ? "bg-primary/15 text-primary"
                    : "bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                {rotuloRua(r)}
              </button>
            ))}
          </div>
        </>
      )}

      {filtro === "duplicados" ? (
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
                          navigate({ to: "/mapa", search: { modo: "visualizacao", pos: p.id } })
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
                {filtrando && ruaFiltro
                  ? `Carregando ${rotuloRua(ruaFiltro)}...`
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
          <ul className="space-y-3">
            {visiveis.map((r) => {
              const internos = internosPorSku.get(r.codigo) ?? [];
              const espacosCaixas = caixasPorSku.get(r.codigo) ?? [];
              const sugestaoFefo = sugestoesFefoPorSku.get(r.codigo) ?? null;
              const img = imagens[r.codigo];
              const alocacoes = sgi.get(r.codigo) ?? [];
              const enderecosDoSku = posicoesPorSku.get(r.codigo) ?? (r.posicao ? [r.posicao] : []);
              const enderecosDinamicos = indiceDinamico.porSku.get(r.codigo) ?? [];
              const grupos = agruparPorEndereco(espacosCaixas);
              return (
<li
                    key={r.codigo}
                    className="grid min-h-[116px] grid-cols-[76px_minmax(0,1fr)] overflow-hidden rounded-xl border border-border/80 bg-card shadow-[0_1px_3px_rgba(15,35,65,0.04)] transition-[border-color,box-shadow] duration-150 hover:border-primary/20 hover:shadow-sm sm:min-h-[128px] sm:grid-cols-[104px_minmax(0,1fr)] md:grid-cols-[120px_minmax(0,1fr)]"
                  >
                    {/* LADO ESQUERDO — IMAGEM (coluna lateral, altura total do card) */}
                    <div className="flex min-h-full items-center justify-center bg-muted/40 p-1.5 sm:p-2">
                      {img?.urlImagem ? (
                        <img
                          src={img.urlThumb || img.urlImagem}
                          alt={`Foto do produto ${r.codigo}`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <ImageOff className="size-8 text-muted-foreground/40" aria-hidden />
                      )}
                    </div>

                    {/* LADO DIREITO — TODAS AS INFORMAÇÕES */}
                    <div className="flex min-w-0 flex-col justify-between p-2.5 sm:p-3">
                      {/* Cabeçalho direito: SKU/desc + menu */}
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <p className="font-mono text-lg font-bold tracking-wider">{r.codigo}</p>
                            {r.estoque != null && (
                              <span
                                className={cn(
                                  "text-[10px] font-bold uppercase",
                                  r.estoque > 0 ? "text-success" : "text-muted-foreground",
                                )}
                              >
                                {r.estoque > 0 ? "✓ Em estoque" : "× Sem estoque"}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs leading-snug text-muted-foreground">
                            {r.naBaseGeral
                              ? r.descricao || "Produto sem descrição"
                              : "SKU não encontrado na Base Geral"}
                          </p>
                        </div>

                        {admin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                aria-label="Ações do produto"
                                className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                              >
                                <MoreVertical className="size-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              {enderecosDoSku[0] && (
                                <DropdownMenuItem
                                  onSelect={() =>
                                    navigate({
                                      to: "/mapa",
                                      search: {
                                        modo: "visualizacao",
                                        pos: enderecosDoSku[0]!.id,
                                      },
                                    })
                                  }
                                >
                                  Abrir no mapa
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onSelect={() =>
                                  navigate({ to: "/mapa", search: { modo: "edicao" } })
                                }
                              >
                                Editar endereço / bipar
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onSelect={() => void trocarImagem(r.codigo)}>
                                {img?.urlImagem ? "Trocar/remover imagem" : "Definir imagem"}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={(e: Event) => {
                                  e.preventDefault();
                                  document.getElementById(`galeria-${r.codigo}`)?.click();
                                }}
                              >
                                Enviar da galeria
                              </DropdownMenuItem>
                              {img?.urlPagina && (
                                <DropdownMenuItem asChild>
                                  <a href={img.urlPagina} target="_blank" rel="noreferrer">
                                    Ver fonte {img.fonte ? `(${img.fonte})` : ""}
                                  </a>
                                </DropdownMenuItem>
                              )}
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

                      {/* LOCALIZAÇÕES OFICIAIS E DINÂMICAS — fontes sempre separadas */}
                      {enderecosDoSku.length ? (
                        <div className="mt-2 min-w-0">
                          <p className="mb-1 flex items-center gap-1 text-[9px] font-bold text-muted-foreground uppercase">
                            <Building2 className="size-3" /> Endereço oficial
                          </p>
                          {enderecosDoSku.map((p) => (
                            <div key={p.id} className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                                <span className="font-bold text-foreground">
                                  {rotuloRua(p.estacao).toUpperCase()}
                                </span>
                                <span className="text-muted-foreground">›</span>
                                <span className="font-bold text-foreground">
                                  RACK {String(p.rack).padStart(2, "0")}
                                </span>
                                <span className="text-muted-foreground">›</span>
                                <span className="font-bold text-foreground">LINHA {p.linha}</span>
                                <span className="text-muted-foreground">›</span>
                                <span className="font-bold text-foreground">
                                  COLUNA {String(p.coluna).toUpperCase()}
                                </span>
                              </div>
                              <p className="mt-0.5 font-mono text-[11px] font-bold text-primary">
                                {enderecoCurto(p)}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">Sem endereço oficial.</p>
                      )}

                      {sugestaoFefo && (
                        <div className="mt-2 min-w-0">
                          <p className="mb-1 flex items-center gap-1 text-[9px] font-bold text-muted-foreground uppercase">
                            <Building2 className="size-3" /> PORTA PALETE
                          </p>
                          <div className="rounded-xl border border-success/30 bg-success/5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[9px] font-bold uppercase tracking-wider text-success">
                                Sugestão de retirada · FEFO
                              </p>
                              <p className="mt-0.5 text-xs font-bold text-foreground">
                                RACK {String(sugestaoFefo.rack).replace(/^RACK\\s*/i, "").padStart(1, "0")} - LINHA {sugestaoFefo.linha} - COLUNA {String(sugestaoFefo.coluna).toUpperCase()}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Validade mais próxima: {rotuloValidade(sugestaoFefo.validade)}
                              </p>
                            </div>
                            <button
                              onClick={() =>
                                navigate({
                                  to: "/caixas-fechadas",
                                  search: { endereco: sugestaoFefo.endereco, sku: r.codigo, edicao: true },
                                })
                              }
                              className="shrink-0 rounded-lg bg-success/10 px-3 py-2 text-[10px] font-bold text-success hover:bg-success/15"
                            >
                              Abrir posição
                            </button>
                          </div>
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
                      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                        {enderecosDoSku[0] ? (
                          <button
                            onClick={() =>
                              navigate({
                                to: "/mapa",
                                search: {
                                  modo: "visualizacao",
                                  pos: enderecosDoSku[0]!.id,
                                },
                              })
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/5"
                          >
                            <MapaIcone className="size-3.5" /> Abrir no mapa
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              navigate({ to: "/mapa", search: { modo: "edicao" } })
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/5"
                          >
                            <MapPin className="size-3.5" /> Endereçar
                          </button>
                        )}

                        {!!grupos.length && (
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <span className="text-[10px] font-bold uppercase text-warning">
                              Caixa fechada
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
                                className="inline-flex items-center gap-1 rounded-md bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-warning hover:bg-warning/15"
                              >
                                <Boxes className="size-3 shrink-0" />
                                <span className="truncate">
                                  {g.endereco} · {g.espacos.length}CX
                                </span>
                              </button>
                            ))}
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
                            "ml-auto text-[10px] font-bold uppercase",
                            enderecosDoSku.length || enderecosDinamicos.length ? "text-success" : "text-destructive",
                          )}
                        >
                          {enderecosDoSku.length || enderecosDinamicos.length ? "✓ Endereçado" : "Sem endereço"}
                        </span>
                      </div>
                    </div>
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
