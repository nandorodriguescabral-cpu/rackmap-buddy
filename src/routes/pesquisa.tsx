import { skusDaPosicao } from "@/lib/sku";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Grid3X3, ImageOff, Map as MapaIcone, MapPin, MoreVertical, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { enderecoCompleto, pesquisar, useApp } from "@/lib/store";
import { enderecoCurto, enderecoLongo, rotuloRua } from "@/lib/endereco";
import { cn } from "@/lib/utils";
import { buscar, criarIndice } from "@/lib/busca";
import { listarLayouts, subendereco, type LayoutInterno } from "@/lib/layout-interno";
import { carregarCaixas, rotuloValidade, estadoValidade, type EspacoCaixa } from "@/lib/caixas";
import { useAuth } from "@/lib/auth";
import {
  carregarImagens,
  definirImagemManual,
  removerImagem,
  type ImagemProduto,
} from "@/lib/imagens";
import { alocacoesPorSku, type AlocacaoSgi } from "@/lib/sgi";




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
  const { pronto, carregar, produtos, posicoes, materiais } = useApp();
  const admin = useAuth((s) => s.admin);
  const [termo, setTermo] = useState(q ?? "");
  const [consulta, setConsulta] = useState(q ?? "");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  /** Filtro rápido por Rua (combina com todos os outros). "" = todas. */
  const [ruaFiltro, setRuaFiltro] = useState("");

  const [layouts, setLayouts] = useState<LayoutInterno[]>([]);
  const [caixas, setCaixas] = useState<EspacoCaixa[]>([]);
  const [imagens, setImagens] = useState<Record<string, ImagemProduto>>({});
  const [sgi, setSgi] = useState<Map<string, AlocacaoSgi[]>>(new Map());

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  // debounce: a pesquisa é local, mas evita reindexar a cada tecla
  useEffect(() => {
    const t = setTimeout(() => setConsulta(termo), 180);
    return () => clearTimeout(t);
  }, [termo]);

  // Caixas Fechadas (planilha online) também entram na pesquisa.
  useEffect(() => {
    void carregarCaixas()
      .then(setCaixas)
      .catch(() => setCaixas([]));
  }, []);

  // Layouts internos (subdivisões da Linha de Separação) entram na pesquisa.
  useEffect(() => {
    void listarLayouts()
      .then(setLayouts)
      .catch(() => setLayouts([]));
  }, []);

  // Cache de imagens e dados recebidos do SGI (ambos opcionais e tolerantes a falha).
  useEffect(() => {
    void carregarImagens().then(setImagens).catch(() => setImagens({}));
    void alocacoesPorSku().then(setSgi).catch(() => setSgi(new Map()));
  }, []);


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
    const extras = [...new Set([...internosPorSku.keys(), ...caixasPorSku.keys()])]
      .filter((sku) => !conhecidos.has(sku))
      .map((sku) => ({
        codigo: sku,
        descricao: "",
        estoque: null,
        posicao: posicoes.find((p) => skusDaPosicao(p.codigo).includes(sku)) ?? null,
        naBaseGeral: false,
      }));
    return [...catalogo, ...extras];
  }, [catalogo, internosPorSku, caixasPorSku, posicoes]);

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
            ...(sgi.get(r.codigo) ?? []).map((a) =>
              [a.endereco, a.rua, a.rack, a.nivel, a.posicao, a.situacao].filter(Boolean).join(" "),
            ),
          ].join(" "),
        })),
      ),
    [catalogoCompleto, internosPorSku, caixasPorSku, sgi],
  );

  const resultados = useMemo(() => {
    const porCodigo = new Map(catalogoCompleto.map((r) => [r.codigo, r]));
    const base = consulta.trim()
      ? buscar(indice, consulta, 300)
          .map((a) => porCodigo.get(a.codigo))
          .filter((r): r is (typeof catalogoCompleto)[number] => !!r)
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
    return porRua.slice(0, 300);
  }, [consulta, indice, catalogoCompleto, filtro, caixasPorSku, ruaFiltro, posicoes]);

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
      setImagens(await carregarImagens());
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
      setImagens(await carregarImagens());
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
          className="h-14 rounded-2xl border-border bg-card pl-12 text-base shadow-sm"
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
            onClick={() => setFiltro(v)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors",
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
              onClick={() => setRuaFiltro("")}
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
                onClick={() => setRuaFiltro(ruaFiltro === r ? "" : r)}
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
                  <span className="font-mono text-lg font-bold tracking-wider">{d.codigo}</span>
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
          <p className="mt-4 mb-2 text-sm font-semibold text-muted-foreground">
            {resultados.length === 1
              ? "1 produto encontrado"
              : `${resultados.length} produtos encontrados`}
          </p>

          <ul className="space-y-3">
            {resultados.map((r) => {
              const internos = internosPorSku.get(r.codigo) ?? [];
              const espacosCaixas = caixasPorSku.get(r.codigo) ?? [];
              const img = imagens[r.codigo];
              const alocacoes = sgi.get(r.codigo) ?? [];
              const enderecosDoSku = posicoesPorSku.get(r.codigo) ?? (r.posicao ? [r.posicao] : []);
              const grupos = agruparPorEndereco(espacosCaixas);
              return (
<li key={r.codigo} className="rounded-2xl bg-card p-4 shadow-sm">
                  {/* Cabeçalho horizontal: imagem + SKU/desc/status + menu */}
                  <div className="flex items-start gap-3">
                    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                      {img?.urlImagem ? (
                        <img
                          src={img.urlThumb || img.urlImagem}
                          alt={`Foto do produto ${r.codigo}`}
                          loading="lazy"
                          decoding="async"
                          className="size-full object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <ImageOff className="size-4 text-muted-foreground/60" aria-hidden />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col flex-wrap gap-0.5 sm:flex-row sm:items-baseline sm:gap-x-3">
                        <p className="font-mono text-xl leading-tight font-bold tracking-wider">
                          {r.codigo}
                        </p>
                        <p className="text-sm leading-snug text-muted-foreground">
                          {r.naBaseGeral
                            ? r.descricao || "Produto sem descrição"
                            : "SKU não encontrado na Base Geral"}
                        </p>
                        {r.estoque != null && (
                          <span
                            className={cn(
                              "text-xs font-semibold",
                              r.estoque > 0 ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            ● {r.estoque > 0 ? "Em estoque" : "Sem estoque"}
                          </span>
                        )}
                      </div>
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
                            onSelect={() => navigate({ to: "/mapa", search: { modo: "edicao" } })}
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

                  {/* LOCALIZAÇÃO — elemento principal do card */}
                  <div className="mt-3 rounded-xl bg-primary/5 p-3">
                    <p className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-primary uppercase">
                      <MapPin className="size-3.5" />
                      {enderecosDoSku.length > 1
                        ? `${enderecosDoSku.length} localizações encontradas`
                        : enderecosDoSku.length
                          ? "Localização"
                          : "Sem endereço"}
                    </p>

                    {enderecosDoSku.length ? (
                      <ul className="mt-2 space-y-2">
                        {enderecosDoSku.map((p) => (
                          <li key={p.id}>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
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
                            <p className="mt-1 font-mono text-xs font-bold text-primary">
                              {enderecoCurto(p)}
                            </p>
                            <button
                              onClick={() =>
                                navigate({ to: "/mapa", search: { modo: "visualizacao", pos: p.id } })
                              }
                              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground uppercase"
                            >
                              <MapaIcone className="size-4" /> Abrir no mapa
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <>
                        <p className="mt-1 text-sm text-muted-foreground">Produto não endereçado.</p>
                        <button
                          onClick={() => navigate({ to: "/mapa", search: { modo: "edicao" } })}
                          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-primary/40 px-3 py-2.5 text-xs font-bold text-primary uppercase"
                        >
                          <MapPin className="size-4" /> Endereçar produto
                        </button>
                      </>
                    )}
                  </div>

                  {!!internos.length && (
                    <div className="mt-2">
                      <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                        Linha de Separação — endereçamento interno
                      </p>
                      <ul className="mt-1 space-y-1">
                        {internos.map(({ layout, sub }) => (
                          <li key={`${layout.id}-${sub}`}>
                            <button
                              onClick={() =>
                                navigate({ to: "/layout-interno", search: { pos: layout.posicaoId } })
                              }
                              className="flex w-full items-center gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-left text-xs font-medium hover:bg-muted"
                            >
                              <Grid3X3 className="size-3.5 shrink-0 text-primary" />
                              <span className="min-w-0 flex-1 truncate">
                                {subendereco(layout, sub)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!!grupos.length && (
                    <div className="mt-2">
                      <p className="text-[10px] font-bold tracking-wider text-warning uppercase">
                        Caixa fechada
                      </p>
                      <ul className="mt-1 space-y-1">
                        {grupos.map((g) => (
                          <li key={g.endereco}>
                            <button
                              onClick={() =>
                                navigate({
                                  to: "/caixas-fechadas",
                                  search: { endereco: g.endereco, edicao: true },
                                })
                              }
                              className="flex w-full items-center gap-2 rounded-xl bg-warning/10 px-3 py-2.5 text-left text-xs font-semibold hover:bg-warning/15"
                            >
                              <Boxes className="size-3.5 shrink-0 text-warning" />
                              <span className="min-w-0 flex-1 truncate">
                                {g.endereco} · {g.espacos.length} cx
                                <span className="ml-1 font-normal text-muted-foreground">
                                  (espaço{g.espacos.length > 1 ? "s" : ""}{" "}
                                  {g.espacos.map((e) => e.slot).join(", ")})
                                </span>
                              </span>
                              <span
                                className={cn(
                                  "shrink-0",
                                  g.pior === "vencido" || g.pior === "critico"
                                    ? "text-destructive"
                                    : "text-muted-foreground",
                                )}
                              >
                                {g.validades.join(" · ") || "sem validade"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!!alocacoes.length && (
                    <div className="mt-2">
                      <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                        SGI / VD+ (somente leitura)
                      </p>
                      <ul className="mt-1 space-y-1">
                        {alocacoes.map((a) => (
                          <li
                            key={`${a.sku}-${a.endereco}`}
                            className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs"
                          >
                            <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1 truncate">
                              {a.endereco ||
                                [a.rua, a.rack, a.nivel, a.posicao].filter(Boolean).join("-")}
                              {a.situacao ? ` · ${a.situacao}` : ""}
                            </span>
                            {a.quantidade != null && (
                              <span className="shrink-0 font-semibold">{a.quantidade}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p
                    className={cn(
                      "mt-3 text-right text-[10px] font-bold uppercase",
                      enderecosDoSku.length ? "text-success" : "text-destructive",
                    )}
                  >
                    {enderecosDoSku.length ? "✓ Endereçado" : "Sem endereço"}
                  </p>
                </li>
              );
            })}
            {!resultados.length && (
              <li className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                Nenhum produto encontrado.
              </li>
            )}
          </ul>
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
