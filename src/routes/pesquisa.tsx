import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { enderecoCompleto, pesquisar, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { SeloMarca } from "@/components/SeloMarca";
import { SELO_DESCONHECIDO } from "@/lib/marcas";

type PesquisaSearch = { q?: string };

export const Route = createFileRoute("/pesquisa")({
  validateSearch: (search: Record<string, unknown>): PesquisaSearch =>
    typeof search["q"] === "string" ? { q: search["q"] } : {},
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
  const [termo, setTermo] = useState(q ?? "");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [marca, setMarca] = useState<string>("todas");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  /**
   * DUPLICIDADE INDEVIDA — apenas da Linha de Separação: o mesmo SKU ocupando
   * mais de um endereço. Múltiplas posições do Porta-Palete são legítimas e
   * NÃO entram aqui (o Porta-Palete tem base própria).
   */
  const duplicados = useMemo(() => {
    const m = new Map<string, typeof posicoes>();
    for (const p of posicoes) {
      if (!p.codigo) continue;
      const arr = m.get(p.codigo) ?? [];
      arr.push(p);
      m.set(p.codigo, arr);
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

  const resultados = useMemo(() => {
    const base = pesquisar(termo, produtos, posicoes, materiais);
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
  }, [termo, produtos, posicoes, materiais, filtro, marca, selos]);


  return (
    <AppShell title="Pesquisa">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="SKU, descrição, rua ou rack"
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

      <p className="mt-3 text-[11px] text-muted-foreground uppercase">{resultados.length} resultado(s)</p>

      <ul className="mt-2 space-y-2">
        {resultados.map((r) => (
          <li key={r.codigo}>
            <button
              onClick={() =>
                navigate({
                  to: "/mapa",
                  search: r.posicao ? { modo: "visualizacao", pos: r.posicao.id } : { modo: "edicao" },
                })
              }
              className="w-full rounded-xl border border-border bg-card p-3 text-left"
            >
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
              {r.posicao ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium">
                  <MapPin className="size-3" /> {enderecoCompleto(r.posicao)}
                </p>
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
            </button>
          </li>
        ))}
      </ul>
    </AppShell>
  );
}
