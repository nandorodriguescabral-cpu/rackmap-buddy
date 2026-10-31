import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Loader2, Pencil, SkipForward, Undo2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RackView } from "@/components/RackView";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { acharRackPorQr, agruparRacks, ordemNavegacao, primeiraPosicaoLivre, useApp } from "@/lib/store";
import { QrCode } from "lucide-react";
import { liberarAudio, somErro, somSucesso } from "@/lib/sons";
import { cn } from "@/lib/utils";
import { listarLayouts } from "@/lib/layout-interno";
import { capacidadePosicoes } from "@/lib/status-posicao";
import { EnderecamentoMassa } from "@/components/EnderecamentoMassa";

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
  const [rackKey, setRackKey] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [comLayout, setComLayout] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

  // posições que possuem layout interno (subendereçamento) ganham marcação
  useEffect(() => {
    void listarLayouts()
      .then((ls) => setComLayout(new Set(ls.map((l) => l.posicaoId))))
      .catch(() => setComLayout(new Set()));
  }, []);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const racks = useMemo(() => agruparRacks(posicoes), [posicoes]);
  const ordem = useMemo(() => ordemNavegacao(racks), [racks]);

  useEffect(() => {
    if (pos) {
      const alvo = posicoes.find((p) => p.id === pos);
      if (alvo) setRackKey(`${alvo.estacao}||${alvo.rack}`);
    }
  }, [pos, posicoes]);

  const rack = racks.find((r) => r.key === rackKey) ?? racks[0];
  const indice = racks.findIndex((r) => r.key === rack?.key);
  // Ruas e racks são SEMPRE derivados da estrutura atual — nada é fixo no código.
  const estacoes = [...new Set(racks.map((r) => r.estacao))];
  const estacaoAtual = rack?.estacao ?? estacoes[0] ?? "";
  const racksVisiveis = estacoes.length > 1 ? racks.filter((r) => r.estacao === estacaoAtual) : racks;

  const avancar = (id: string) => {
    const i = ordem.indexOf(id);
    const proximo = ordem[i + 1];
    if (!proximo) {
      setSelecionada(null);
      return;
    }
    const alvo = posicoes.find((p) => p.id === proximo);
    if (alvo) setRackKey(`${alvo.estacao}||${alvo.rack}`);
    setSelecionada(proximo);
  };

  /** QR do rack: "RUA-RACK" abre o rack e já seleciona a primeira posição livre. */
  const lerQr = (texto: string) => {
    liberarAudio();
    const alvo = acharRackPorQr(texto, racks);
    setQr("");
    if (!alvo) {
      somErro();
      return;
    }
    somSucesso();
    setEdicao(true);
    setRackKey(alvo.key);
    setSelecionada(primeiraPosicaoLivre(alvo));
  };

  const capacidadeRua = capacidadePosicoes(racksVisiveis.flatMap((r) => r.posicoes));
  const { ocupadas, cheias, livres } = capacidadeRua;
  const totalRua = capacidadeRua.total;

  return (
    <AppShell title="Mapa">
      <div className="sticky top-14 z-20 -mx-3 mb-4 rounded-b-2xl border border-t-0 border-border/70 bg-card/95 px-3 py-3 shadow-[0_4px_16px_rgba(15,35,65,0.045)] backdrop-blur-xl sm:-mx-5 sm:px-5 lg:-mx-7 lg:px-7">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-border/80 bg-muted/70 p-1">
            <button
              onClick={() => {
                setEdicao(false);
                setSelecionada(null);
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-semibold transition-all",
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
          {edicao && posSelecionada && (
            <Button
              variant="secondary"
              size="sm"
              // avanço local e imediato: sem confirmação, sem rede, sem alteração falsa
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => avancar(posSelecionada)}
            >
              <SkipForward className="size-4" /> Pular posição
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-9 rounded-lg text-muted-foreground"
            disabled={!alteracoes.length}
            onClick={desfazer}
          >
            <Undo2 className="size-4" /> {alteracoes.length}
          </Button>
        </div>

        {edicao && <div className="mt-2"><EnderecamentoMassa /></div>}
        {estacoes.length > 1 && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
            {estacoes.map((e) => (
              <button
                key={e}
                onClick={() => setRackKey(racks.find((r) => r.estacao === e)?.key ?? null)}
                className={cn(
                  "shrink-0 rounded-lg border border-border/80 px-3 py-1.5 text-[11px] font-semibold transition-colors",
                  e === estacaoAtual ? "border-accent bg-accent text-accent-foreground" : "bg-card",
                )}
              >
                {e || "Rua —"}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {racksVisiveis.map((r) => (
            <button
              key={r.key}
              onClick={() => setRackKey(r.key)}
              className={cn(
                "min-w-12 shrink-0 rounded-lg border border-border/80 px-3 py-2 font-mono text-xs font-bold transition-all",
                r.key === rack?.key ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {String(r.rack).padStart(2, "0")}
            </button>
          ))}
        </div>
      </div>

      {!posSelecionada && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-border/80 bg-card px-3 py-2.5 shadow-sm">
          <QrCode className="size-4 shrink-0 text-muted-foreground" />
          <input
            value={qr}
            onChange={(e) => setQr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                lerQr(qr);
              }
            }}
            placeholder="Bipe o QR do rack (Rua-Rack)"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
      )}

      {totalRua > 0 && (
        <p className="mb-2 inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border/70 bg-card px-3 py-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase shadow-sm">
          {estacaoAtual || "Rua"} · {ocupadas}/{totalRua} ocupadas ·{" "}
          {Math.round((ocupadas / totalRua) * 100)}% endereçado · {livres} livres
          {cheias > 0 ? ` · ${cheias} cheias` : ""}
        </p>
      )}

      {!pronto ? (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando mapa...
          </p>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 25 }).map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-md" />
            ))}
          </div>
        </div>
      ) : rack ? (
        <>
          <RackView
            rack={rack}
            edicao={edicao}
            posSelecionada={posSelecionada}
            destaque={pos ?? null}
            onSelecionar={setSelecionada}
            onAvancar={avancar}
            comLayout={comLayout}
            onLayoutInterno={(id) => void navigate({ to: "/layout-interno", search: { pos: id } })}
          />
          <div className="mt-3 flex justify-between gap-2">
            <Button
              variant="secondary"
              disabled={indice <= 0}
              onClick={() => setRackKey(racks[indice - 1]!.key)}
            >
              <ChevronLeft className="size-4" /> Anterior
            </Button>
            <Button
              variant="secondary"
              disabled={indice >= racks.length - 1}
              onClick={() => setRackKey(racks[indice + 1]!.key)}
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
