import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Pencil, Undo2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RackView } from "@/components/RackView";
import { Button } from "@/components/ui/button";
import { agruparRacks, ordemNavegacao, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

type MapaSearch = { modo?: "visualizacao" | "edicao"; pos?: string };

export const Route = createFileRoute("/mapa")({
  validateSearch: (search: Record<string, unknown>): MapaSearch => ({
    modo: search["modo"] === "edicao" ? "edicao" : "visualizacao",
    ...(typeof search["pos"] === "string" ? { pos: search["pos"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Mapa de racks — Endereçamento" },
      {
        name: "description",
        content: "Mapa visual de 50 racks com edição direta por toque: digite 5 dígitos e avance automaticamente.",
      },
      { property: "og:title", content: "Mapa de racks — Endereçamento" },
      { property: "og:description", content: "Visualize e edite os endereçamentos direto no mapa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Mapa,
});

function Mapa() {
  const { modo, pos } = Route.useSearch();
  const { pronto, carregar, posicoes, alteracoes, desfazer, posSelecionada, setSelecionada } = useApp();
  const [edicao, setEdicao] = useState(modo === "edicao");
  const [rackAtual, setRackAtual] = useState(1);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const racks = useMemo(() => agruparRacks(posicoes), [posicoes]);
  const ordem = useMemo(() => ordemNavegacao(racks), [racks]);

  useEffect(() => {
    if (pos) setRackAtual(Number(pos.split("-")[0]));
  }, [pos]);

  const rack = racks.find((r) => r.rack === rackAtual) ?? racks[0];
  const indice = racks.findIndex((r) => r.rack === rack?.rack);

  const avancar = (id: string) => {
    const i = ordem.indexOf(id);
    const proximo = ordem[i + 1];
    if (!proximo) {
      setSelecionada(null);
      return;
    }
    setRackAtual(Number(proximo.split("-")[0]));
    setSelecionada(proximo);
  };

  return (
    <AppShell title="Mapa">
      <div className="sticky top-14 z-20 -mx-4 mb-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border p-0.5">
            <button
              onClick={() => {
                setEdicao(false);
                setSelecionada(null);
              }}
              className={cn(
                "flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold",
                !edicao && "bg-secondary",
              )}
            >
              <Eye className="size-4" /> Visualizar
            </button>
            <button
              onClick={() => setEdicao(true)}
              className={cn(
                "flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold",
                edicao && "bg-primary text-primary-foreground",
              )}
            >
              <Pencil className="size-4" /> Edição
            </button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            disabled={!alteracoes.length}
            onClick={desfazer}
          >
            <Undo2 className="size-4" /> {alteracoes.length}
          </Button>
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
          {racks.map((r) => (
            <button
              key={r.rack}
              onClick={() => setRackAtual(r.rack)}
              className={cn(
                "min-w-11 shrink-0 rounded-md border border-border px-2 py-1.5 font-mono text-xs font-bold",
                r.rack === rack?.rack ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {String(r.rack).padStart(2, "0")}
            </button>
          ))}
        </div>
      </div>

      {rack ? (
        <>
          <RackView
            rack={rack}
            edicao={edicao}
            posSelecionada={posSelecionada}
            destaque={pos ?? null}
            onSelecionar={setSelecionada}
            onAvancar={avancar}
          />
          <div className="mt-3 flex justify-between gap-2">
            <Button
              variant="secondary"
              disabled={indice <= 0}
              onClick={() => setRackAtual(racks[indice - 1]!.rack)}
            >
              <ChevronLeft className="size-4" /> Anterior
            </Button>
            <Button
              variant="secondary"
              disabled={indice >= racks.length - 1}
              onClick={() => setRackAtual(racks[indice + 1]!.rack)}
            >
              Próximo <ChevronRight className="size-4" />
            </Button>
          </div>
          {edicao && (
            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              Toque na posição, digite os 5 dígitos e o sistema salva e avança sozinho.
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum rack disponível.</p>
      )}
    </AppShell>
  );
}
