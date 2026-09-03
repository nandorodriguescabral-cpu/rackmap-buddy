import { skusDaPosicao } from "@/lib/sku";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Grid3X3, ImageOff, MapPin, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { enderecoCompleto, pesquisar, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { SeloMarca } from "@/components/SeloMarca";
import { SELO_DESCONHECIDO } from "@/lib/marcas";
import { carregarPortaPalete, rotuloEndereco, type PosicaoPP } from "@/lib/portapalete";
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
import { descobrirNoNavegador } from "@/lib/imagens-descoberta";
import { alocacoesPorSku, type AlocacaoSgi } from "@/lib/sgi";




type PesquisaSearch = { q?: string };

export const Route = createFileRoute("/pesquisa")({
  // um SKU só de números chega como number na URL: sempre tratar como texto
  validateSearch: (search: Record<string, unknown>): PesquisaSearch =>
    search["q"] == null || search["q"] === "" ? {} : { q: String(search["q"]) },

  head: () => ({
    meta: [
      { title: "Pesquisa de produtos — Endereçamento" },
      {
        name: "description",
        content: "Pesquise por código, descrição ou rack e vá direto até a posição do produto no mapa.",
      },
      { property: "og:title", content: "Pesquisa de produtos — Endereçamento" },
      { property: "og:description", content: "Encontre qualquer produto e sua posição física." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pesquisa,
});

type Filtro = "todos" | "enderecados" | "sem" | "comestoque" | "semestoque" | "duplicados";

function Pesquisa() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const { pronto, carregar, produtos, posicoes, materiais, marcas, selos } = useApp();
  const admin = useAuth((s) => s.admin);
  const [termo, setTermo] = useState(q ?? "");
  const [consulta, setConsulta] = useState(q ?? "");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [marca, setMarca] = useState<string>("todas");

  const [pp, setPp] = useState<PosicaoPP[]>([]);
  const [layouts, setLayouts] = useState<LayoutInterno[]>([]);
  const [caixas, setCaixas] = useState<EspacoCaixa[]>([]);
  const [imagens, setImagens] = useState<Record<string, ImagemProduto>>({});
  const [sgi, setSgi] = useState<Map<string, AlocacaoSgi[]>>(new Map());
  const [buscandoImg, setBuscandoImg] = useState(false);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  // debounce: a pesquisa é local, mas evita reindexar a cada tecla
  useEffect(() => {
    const t = setTimeout(() => setConsulta(termo), 180);
    return () => clearTimeout(t);
  }, [termo]);

  // Porta-Palete sempre lido do banco/cache atual — nunca de dados de tela.
  useEffect(() => {
    void carregarPortaPalete().then(setPp);
  }, []);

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

  /** Todos os endereços do Porta-Palete por SKU (a duplicidade é permitida). */
  const ppPorSku = useMemo(() => {
    const m = new Map<string, { pos: PosicaoPP; caixas: number }[]>();
    for (const p of pp)
      for (const i of p.itens) {
        const arr = m.get(i.sku) ?? [];
        arr.push({ pos: p, caixas: i.caixas });
        m.set(i.sku, arr);
      }
    return m;
  }, [pp]);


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
   * mais de um endereço. Múltiplas posições do Porta-Palete são legítimas e
   * NÃO entram aqui (o Porta-Palete tem base própria).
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
    const extras = [...new Set([...ppPorSku.keys(), ...internosPorSku.keys(), ...caixasPorSku.keys()])]
      .filter((sku) => !conhecidos.has(sku))
      .map((sku) => ({
        codigo: sku,
        descricao: "",
        estoque: null,
        posicao: posicoes.find((p) => skusDaPosicao(p.codigo).includes(sku)) ?? null,
        naBaseGeral: false,
      }));
    return [...catalogo, ...extras];
  }, [catalogo, ppPorSku, internosPorSku, caixasPorSku, posicoes]);

  const indice = useMemo(
    () =>
      criarIndice(
        catalogoCompleto.map((r) => ({
          codigo: r.codigo,
          descricao: r.descricao,
          extra: [
            selos[r.codigo]?.nome ?? "",
            r.posicao ? enderecoCompleto(r.posicao) : "",
            ...(ppPorSku.get(r.codigo) ?? []).map((e) => rotuloEndereco(e.pos, e.pos.label)),
            ...(internosPorSku.get(r.codigo) ?? []).map((e) => subendereco(e.layout, e.sub)),
            ...(caixasPorSku.get(r.codigo) ?? []).map((e) => `${e.endereco} ${rotuloValidade(e.validade)}`),
            ...(sgi.get(r.codigo) ?? []).map((a) =>
              [a.endereco, a.rua, a.rack, a.nivel, a.posicao, a.situacao].filter(Boolean).join(" "),
            ),
          ].join(" "),
        })),
      ),
    [catalogoCompleto, ppPorSku, internosPorSku, caixasPorSku, sgi, selos],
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
            : filtro === "comestoque"
              ? base.filter((r) => (r.estoque ?? 0) > 0)
              : base.filter((r) => (r.estoque ?? 0) <= 0);
    const porMarca =
      marca === "todas"
        ? filtrado
        : filtrado.filter((r) => (selos[r.codigo]?.selo ?? SELO_DESCONHECIDO) === marca);
    return porMarca.slice(0, 300);
  }, [consulta, indice, catalogoCompleto, filtro, marca, selos]);

  /**
   * Descoberta de imagens em SEGUNDO PLANO, só para os primeiros resultados
   * visíveis e apenas quando o SKU ainda não tem registro no cache. Falha em
   * silêncio: a pesquisa nunca depende de fonte externa.
   */
  useEffect(() => {
    const alvos = resultados
      .slice(0, 8)
      .filter((r) => r.naBaseGeral && r.descricao && !imagens[r.codigo])
      .map((r) => ({
        codigo: r.codigo,
        descricao: r.descricao,
        marca: selos[r.codigo]?.nome ?? "",
      }));
    if (!alvos.length) return;
    let cancelado = false;
    const t = setTimeout(() => {
      void descobrirNoNavegador(
        alvos.map((a) => ({ sku: a.codigo, descricao: a.descricao, marca: a.marca })),
      )
        .then(async () => {
          if (!cancelado) setImagens(await carregarImagens());
        })
        .catch(() => undefined);
    }, 700);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [resultados, imagens, selos]);

  const forcarBusca = async (sku: string, descricao: string) => {
    setBuscandoImg(true);
    try {
      const n = await descobrirNoNavegador([{ sku, descricao, marca: selos[sku]?.nome ?? "" }]);
      setImagens(await carregarImagens());
      if (n) toast.success("Imagem encontrada");
      else toast.info("Nenhuma imagem confiável encontrada nas lojas oficiais");
    } catch {
      toast.error("Não consegui consultar a fonte externa agora");
    } finally {
      setBuscandoImg(false);
    }
  };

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
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="🔎 Buscar produto por SKU ou descrição..."
          className="h-12 pl-9"
        />
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["todos", "Todos"],
            ["enderecados", "Endereçados"],
            ["sem", "Em estoque sem endereço"],
            ["comestoque", "Com estoque"],
            ["semestoque", "Sem estoque"],
            ["duplicados", "Endereços duplicados"],

          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setFiltro(v)}
            className={cn(
              "shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-semibold",
              filtro === v ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {[
          { v: "todas", label: "Todas as marcas" },
          ...marcas.filter((m) => m.ativa).map((m) => ({ v: m.selo, label: `${m.selo} · ${m.nome}` })),
          { v: SELO_DESCONHECIDO, label: "Não identificada" },
        ].map((o) => (
          <button
            key={o.v}
            onClick={() => setMarca(o.v)}
            className={cn(
              "shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-semibold",
              marca === o.v ? "border-accent bg-accent text-accent-foreground" : "bg-card",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>

      {filtro === "duplicados" ? (
        <>
          <p className="mt-3 text-[11px] text-muted-foreground uppercase">
            {duplicados.length} SKU(s) com mais de um endereço na Linha de Separação
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            No Porta-Palete o mesmo SKU pode ocupar várias posições — isso não é duplicidade.
          </p>
          <ul className="mt-2 space-y-2">
            {duplicados.map((d) => (
              <li key={d.codigo} className="rounded-xl border border-warning/50 bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <SeloMarca info={selos[d.codigo]} />
                    <span className="font-mono text-base font-bold tracking-wider">{d.codigo}</span>
                  </span>
                  <span className="rounded-md bg-warning/20 px-2 py-0.5 text-[10px] font-bold text-warning uppercase">
                    {d.posicoes.length} endereços
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{d.descricao || "Produto sem descrição"}</p>
                <ul className="mt-2 space-y-1">
                  {d.posicoes.map((p) => (
                    <li key={p.id}>
                      <button
                        onClick={() =>
                          navigate({ to: "/mapa", search: { modo: "visualizacao", pos: p.id } })
                        }
                        className="flex w-full items-center gap-1 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                      >
                        <MapPin className="size-3" /> {enderecoCompleto(p)}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            {!duplicados.length && (
              <li className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Nenhuma duplicidade encontrada na Linha de Separação.
              </li>
            )}
          </ul>
        </>
      ) : (
        <>
      <p className="mt-3 text-[11px] text-muted-foreground uppercase">{resultados.length} resultado(s)</p>

      <ul className="mt-2 space-y-2">

        {resultados.map((r) => {
          const enderecosPP = ppPorSku.get(r.codigo) ?? [];
          const internos = internosPorSku.get(r.codigo) ?? [];
          const espacosCaixas = caixasPorSku.get(r.codigo) ?? [];
          const img = imagens[r.codigo];
          const alocacoes = sgi.get(r.codigo) ?? [];
          return (
          <li key={r.codigo} className="rounded-xl border border-border bg-card p-3">
              <div className="flex gap-3">
                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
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
                    <ImageOff className="size-5 text-muted-foreground" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <SeloMarca info={selos[r.codigo]} />
                  <span className="font-mono text-base font-bold tracking-wider">{r.codigo}</span>
                </span>

                {r.estoque != null && (
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                      r.estoque > 0 ? "bg-success/20 text-success" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {r.estoque > 0 ? `em estoque · ${r.estoque}` : "sem estoque"}
                  </span>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {r.naBaseGeral
                  ? r.descricao || "Produto sem descrição"
                  : "SKU não encontrado na Base Geral"}
              </p>
              {admin && (
                <div className="mt-1 flex flex-wrap gap-2 text-[10px]">
                  <button
                    onClick={() => void trocarImagem(r.codigo)}
                    className="rounded-md border border-border px-2 py-0.5 font-semibold hover:bg-accent"
                  >
                    {img?.urlImagem ? "Trocar/remover imagem" : "Definir imagem"}
                  </button>
                  <label className="cursor-pointer rounded-md border border-border px-2 py-0.5 font-semibold hover:bg-accent">
                    Enviar da galeria
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(ev) => {
                        const f = ev.target.files?.[0];
                        ev.target.value = "";
                        if (f) void imagemDaGaleria(r.codigo, f);
                      }}
                    />
                  </label>

                  <button
                    disabled={buscandoImg}
                    onClick={() => void forcarBusca(r.codigo, r.descricao)}
                    className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-semibold hover:bg-accent disabled:opacity-50"
                  >
                    <RefreshCw className="size-3" /> Nova busca
                  </button>
                  {img?.urlPagina && (
                    <a
                      href={img.urlPagina}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-border px-2 py-0.5 font-semibold hover:bg-accent"
                    >
                      Ver fonte {img.fonte ? `(${img.fonte})` : ""}
                    </a>
                  )}
                </div>
              )}
                </div>
              </div>

              {!!alocacoes.length && (
                <>
                  <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">
                    SGI / VD+ (somente leitura)
                  </p>
                  <ul className="mt-1 space-y-1">
                    {alocacoes.map((a) => (
                      <li
                        key={`${a.sku}-${a.endereco}`}
                        className="flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1.5 text-[11px]"
                      >
                        <MapPin className="size-3 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">
                          {a.endereco || [a.rua, a.rack, a.nivel, a.posicao].filter(Boolean).join("-")}
                          {a.situacao ? ` · ${a.situacao}` : ""}
                        </span>
                        {a.quantidade != null && (
                          <span className="shrink-0 font-semibold">{a.quantidade}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}


              <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">
                Endereçamento — Linha de Separação
              </p>
              {r.posicao ? (
                <button
                  onClick={() =>
                    navigate({ to: "/mapa", search: { modo: "visualizacao", pos: r.posicao!.id } })
                  }
                  className="mt-1 flex w-full items-center gap-1 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                >
                  <MapPin className="size-3 shrink-0" /> {enderecoCompleto(r.posicao)}
                </button>
              ) : (
                <p
                  className={cn(
                    "mt-1 text-[11px] font-semibold uppercase",
                    (r.estoque ?? 0) > 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {(r.estoque ?? 0) > 0 ? "em estoque · sem endereço" : "sem estoque · sem endereço"}
                </p>
              )}

              {!!internos.length && (
                <>
                  <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">
                    Endereçamento interno — Linha de Separação
                  </p>
                  <ul className="mt-1 space-y-1">
                    {internos.map(({ layout, sub }) => (
                      <li key={`${layout.id}-${sub}`}>
                        <button
                          onClick={() =>
                            navigate({ to: "/layout-interno", search: { pos: layout.posicaoId } })
                          }
                          className="flex w-full items-center gap-1 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                        >
                          <Grid3X3 className="size-3 shrink-0" />
                          <span className="min-w-0 flex-1 truncate">{subendereco(layout, sub)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">
                Endereçamento — Porta-Palete
              </p>
              {enderecosPP.length ? (
                <ul className="mt-1 space-y-1">
                  {enderecosPP.map(({ pos, caixas }) => (
                    <li key={pos.id}>
                      <button
                        onClick={() => navigate({ to: "/porta-palete", search: { pos: pos.id } })}
                        className="flex w-full items-center gap-1 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                      >
                        <Boxes className="size-3 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{rotuloEndereco(pos, pos.label)}</span>
                        <span className="shrink-0 font-semibold text-primary">{caixas} cx</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">sem endereço no Porta-Palete</p>
              )}

              {!!espacosCaixas.length && (
                <>
                  <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">
                    Caixas Fechadas — validade
                  </p>
                  <ul className="mt-1 space-y-1">
                    {agruparPorEndereco(espacosCaixas).map((g) => (
                      <li key={g.endereco}>
                        <button
                          onClick={() =>
                            navigate({
                              to: "/caixas-fechadas",
                              search: { endereco: g.endereco, edicao: true },
                            })
                          }
                          className="flex w-full items-center gap-1 rounded-md border border-border px-2 py-1.5 text-left text-[11px] font-medium hover:bg-accent"
                        >
                          <Boxes className="size-3 shrink-0" />
                          <span className="min-w-0 flex-1 truncate">
                            {g.endereco} — {g.espacos.length} cx
                            <span className="ml-1 text-muted-foreground">
                              (espaço{g.espacos.length > 1 ? "s" : ""}{" "}
                              {g.espacos.map((e) => e.slot).join(", ")})
                            </span>
                          </span>
                          <span
                            className={cn(
                              "shrink-0 font-semibold",
                              g.pior === "vencido" || g.pior === "critico"
                                ? "text-destructive"
                                : "text-primary",
                            )}
                          >
                            {g.validades.join(" · ") || "sem validade"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

          </li>
          );
        })}

      </ul>
        </>
      )}
    </AppShell>

  );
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
