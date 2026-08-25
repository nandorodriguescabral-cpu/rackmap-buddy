import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { pesquisar, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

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

type Filtro = "todos" | "enderecados" | "sem";

function Pesquisa() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const { pronto, carregar, produtos, posicoes } = useApp();
  const [termo, setTermo] = useState(q ?? "");
  const [filtro, setFiltro] = useState<Filtro>("todos");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const resultados = useMemo(() => {
    const base = pesquisar(termo, produtos, posicoes);
    const filtrado =
      filtro === "todos" ? base : base.filter((r) => (filtro === "sem" ? !r.posicao : !!r.posicao));
    return filtrado.slice(0, 300);
  }, [termo, produtos, posicoes, filtro]);

  return (
    <AppShell title="Pesquisa">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Código, descrição ou rack"
          className="h-12 pl-9"
        />
      </div>

      <div className="mt-3 flex gap-2">
        {(
          [
            ["todos", "Todos"],
            ["enderecados", "Endereçados"],
            ["sem", "Sem endereço"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setFiltro(v)}
            className={cn(
              "rounded-full border border-border px-3 py-1.5 text-xs font-semibold",
              filtro === v ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground uppercase">{resultados.length} resultado(s)</p>

      <ul className="mt-2 space-y-2">
        {resultados.map(({ produto, posicao }) => (
          <li key={produto.codigo}>
            <button
              onClick={() =>
                navigate({
                  to: "/mapa",
                  search: posicao ? { modo: "visualizacao", pos: posicao.id } : { modo: "edicao" },
                })
              }
              className="w-full rounded-xl border border-border bg-card p-3 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-base font-bold tracking-wider">{produto.codigo}</span>
                {posicao ? (
                  <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-bold">
                    {posicao.label}
                  </span>
                ) : (
                  <span className="rounded-md bg-destructive/20 px-2 py-0.5 text-[10px] font-bold text-destructive uppercase">
                    sem endereço
                  </span>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{produto.descricao || "Produto sem descrição"}</p>
              {posicao && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="size-3" /> Rack {posicao.rack} · Linha {posicao.linha} · Coluna{" "}
                  {posicao.coluna}
                </p>
              )}
            </button>
          </li>
        ))}
      </ul>
    </AppShell>
  );
}
