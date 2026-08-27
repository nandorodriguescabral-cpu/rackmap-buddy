import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Package, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { useApp, enderecoCompleto } from "@/lib/store";
import { fmt, fmtPct, indicadoresProdutos } from "@/lib/indicadores";
import { cn } from "@/lib/utils";
import { SeloMarca } from "@/components/SeloMarca";

export const Route = createFileRoute("/produtos")({
  head: () => ({
    meta: [
      { title: "Produtos — RackMap Buddy" },
      {
        name: "description",
        content:
          "Base geral de produtos: cadastrados, em estoque, sem estoque e produtos com estoque ainda sem endereço.",
      },
      { property: "og:title", content: "Base geral de produtos — RackMap Buddy" },
      { property: "og:description", content: "Cadastro, estoque e situação de endereçamento por SKU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Produtos,
});

type Filtro = "todos" | "estoque" | "sem_estoque" | "pendentes";

function Produtos() {
  const { pronto, carregar, materiais, posicoes, produtos, selos } = useApp();
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const ind = useMemo(() => indicadoresProdutos(materiais, posicoes, produtos), [materiais, posicoes, produtos]);
  const porSku = useMemo(
    () => new Map(posicoes.filter((p) => p.codigo).map((p) => [p.codigo!, p])),
    [posicoes],
  );

  const lista = useMemo(() => {
    const t = termo.trim().toLowerCase();
    return materiais
      .filter((m) => {
        const est = m.estoque ?? 0;
        const pos = porSku.get(m.sku) ?? null;
        if (filtro === "estoque" && est <= 0) return false;
        if (filtro === "sem_estoque" && est > 0) return false;
        if (filtro === "pendentes" && !(est > 0 && !pos)) return false;
        if (!t) return true;
        return m.sku.includes(t) || m.descricao.toLowerCase().includes(t);
      })
      .slice(0, 300);
  }, [materiais, porSku, filtro, termo]);

  return (
    <AppShell title="Produtos">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["Cadastrados", ind.cadastrados],
          ["Em estoque", ind.emEstoque],
          ["Sem estoque", ind.semEstoque],
          ["Em estoque endereçados", ind.emEstoqueEnderecados],
          ["Em estoque sem endereço", ind.emEstoqueSemEndereco],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{k}</p>
            <p className="mt-1 text-2xl font-semibold">{fmt(Number(v))}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Endereçamento considera somente produtos com estoque: {fmtPct(ind.percEnderecamento)}.
      </p>

      <div className="relative mt-4">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="SKU ou descrição"
          className="h-11 pl-9"
        />
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["todos", "Todos"],
            ["estoque", "Em estoque"],
            ["sem_estoque", "Sem estoque"],
            ["pendentes", "Em estoque sem endereço"],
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

      {!materiais.length ? (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <Package className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Base geral de produtos ainda não importada</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {lista.map((m) => {
            const pos = porSku.get(m.sku) ?? null;
            const est = m.estoque ?? 0;
            return (
              <li key={m.sku} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <SeloMarca info={selos[m.sku]} />
                    <span className="font-mono text-base font-bold tracking-wider">{m.sku}</span>
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                      est > 0 ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {est > 0 ? `em estoque · ${fmt(est)}` : "sem estoque"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{m.descricao || "Produto sem descrição"}</p>
                <p className="mt-1 text-[11px] font-medium">
                  {pos ? enderecoCompleto(pos) : est > 0 ? "Sem endereço (pendência)" : "Sem endereço"}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
