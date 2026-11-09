import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Loader2, MapPinned, Pencil, QrCode, SkipForward, Undo2, Warehouse } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RackView } from "@/components/RackView";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { acharRackPorQr, agruparRacks, ordemNavegacao, primeiraPosicaoLivre, useApp } from "@/lib/store";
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
      <section className="map-control-panel relative z-10 -mx-3 mb-4 overflow-hidden rounded-b-[22px] border border-t-0 border-border/70 bg-card shadow-[0_8px_28px_rgba(15,35,65,0.055)] sm:-mx-5 lg:-mx-7">
        <div className="map-control-hero relative overflow-hidden border-b border-border/60 px-4 py-3 sm:px-5 sm:py-3.5 lg:px-7 lg:py-4">
          <div className="pointer-events-none absolute -right-5 -top-9 opacity-[0.075]" aria-hidden="true">
            <Warehouse className="size-36 text-primary sm:size-40" strokeWidth={1.1} />
          </div>
          <div className="relative flex flex-col items-stretch gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-primary/10 bg-primary/10 text-primary shadow-sm sm:size-12">
                <MapPinned className="size-5 sm:size-[22px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.19em] text-primary sm:text-[10px]">VD AMS · OPERAÇÃO</p>
                <h2 className="mt-0.5 text-base font-extrabold tracking-tight text-foreground sm:text-lg">Mapa de Endereçamento</h2>
                <p className="mt-0.5 text-[10px] text-muted-foreground sm:text-xs">Navegue por área, rua e rack</p>
              </div>
            </div>
            <div className="relative flex w-full shrink-0 items-center rounded-xl border border-border/80 bg-background/85 p-1 shadow-sm lg:w-auto">
              <button
                type="button"
                aria-pressed={!edicao}
                onClick={() => {
                  setEdicao(false);
                  setSelecionada(null);
                }}
                className={cn(
                  "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold transition-all lg:flex-none sm:px-3 sm:text-xs",
                  !edicao ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Eye className="size-4" /> Visualizar
              </button>
              <button
                type="button"
                aria-pressed={edicao}
                onClick={() => setEdicao(true)}
                className={cn(
                  "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold transition-all lg:flex-none sm:px-3 sm:text-xs",
                  edicao ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Pencil className="size-4" /> Edição
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4 px-3 py-3 sm:px-5 sm:py-4 lg:px-7">
          <div className="flex flex-wrap items-center gap-2">
            {edicao && posSelecionada && (
              <Button
                variant="secondary"
                size="sm"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => avancar(posSelecionada)}
                className="h-8 rounded-lg text-xs"
              >
                <SkipForward className="size-3.5" /> Pular posição
              </Button>
            )}
            <div className="ml-auto flex items-center gap-2 rounded-lg bg-muted/55 px-2.5 py-1.5">
              <span className="text-[10px] font-medium text-muted-foreground">Alterações pendentes</span>
              <span className="min-w-5 text-center font-mono text-xs font-bold tabular-nums text-foreground">{alteracoes.length}</span>
              <button
                type="button"
                aria-label="Desfazer última alteração"
                title="Desfazer última alteração"
                disabled={!alteracoes.length}
                onClick={desfazer}
                className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-primary disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Undo2 className="size-4" />
              </button>
            </div>
          </div>

          {edicao && <div className="rounded-xl border border-primary/10 bg-primary/[0.035] p-2.5 sm:p-3"><EnderecamentoMassa /></div>}

          {estacoes.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Área / Rua</p>
                <span className="text-[10px] font-medium text-muted-foreground">{estacoes.length} {estacoes.length === 1 ? "opção" : "opções"}</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
                {estacoes.map((e) => {
                  const ativa = e === estacaoAtual;
                  return (
                    <button
                      key={e}
                      type="button"
                      aria-pressed={ativa}
                      onClick={() => setRackKey(racks.find((r) => r.estacao === e)?.key ?? null)}
                      className={cn(
                        "group flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all",
                        ativa
                          ? "border-primary/25 bg-primary/10 text-primary shadow-[inset_0_0_0_1px_rgba(37,99,235,0.04)]"
                          : "border-border/75 bg-background text-muted-foreground hover:border-primary/25 hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <span className={cn("size-1.5 rounded-full", ativa ? "bg-primary" : "bg-muted-foreground/35")} />
                      {e || "Rua —"}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Rack selecionado</p>
              <span className="text-[10px] text-muted-foreground">{racksVisiveis.length} disponíveis nesta área</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
              {racksVisiveis.map((r) => {
                const ativo = r.key === rack?.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setRackKey(r.key)}
                    className={cn(
                      "flex min-h-11 min-w-[54px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-1.5 transition-all",
                      ativo
                        ? "border-primary bg-primary text-primary-foreground shadow-[0_3px_10px_rgba(37,99,235,0.18)]"
                        : "border-border/75 bg-background text-foreground hover:border-primary/30 hover:bg-primary/[0.045]",
                    )}
                  >
                    <span className={cn("text-[8px] font-semibold uppercase tracking-[0.12em]", ativo ? "text-primary-foreground/75" : "text-muted-foreground")}>Rack</span>
                    <span className="font-mono text-sm font-extrabold tabular-nums">{String(r.rack).padStart(2, "0")}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {!posSelecionada && (
        <div className="mb-3 flex items-center gap-3 rounded-2xl border border-border/75 bg-card px-3.5 py-3 shadow-[0_3px_12px_rgba(15,35,65,0.045)] transition-colors focus-within:border-primary/35 focus-within:ring-2 focus-within:ring-primary/10">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary">
            <QrCode className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor="map-rack-qr" className="mb-0.5 block text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Acesso rápido</label>
            <input
              id="map-rack-qr"
              value={qr}
              onChange={(e) => setQr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  lerQr(qr);
                }
              }}
              placeholder="Bipe o QR do rack (Rua-Rack)"
              className="w-full bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
            />
          </div>
          <span className="hidden rounded-md border border-border/70 bg-muted/50 px-2 py-1 text-[9px] font-semibold text-muted-foreground sm:inline-flex">ENTER</span>
        </div>
      )}

      {totalRua > 0 && (
        <section className="mb-3 rounded-2xl border border-border/70 bg-card p-3 shadow-[0_3px_12px_rgba(15,35,65,0.035)] sm:p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-muted-foreground">{estacaoAtual || "Rua"} · Ocupação da área</p>
            <span className="text-xs font-extrabold tabular-nums text-primary">{Math.round((ocupadas / totalRua) * 100)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.min(100, (ocupadas / totalRua) * 100)}%` }} />
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <p className="text-base font-extrabold leading-none tabular-nums text-foreground">{ocupadas}</p>
              <p className="mt-1 text-[9px] font-medium text-muted-foreground">Ocupadas</p>
            </div>
            <div className="min-w-0 border-x border-border/60 px-2">
              <p className="text-base font-extrabold leading-none tabular-nums text-foreground">{livres}</p>
              <p className="mt-1 text-[9px] font-medium text-muted-foreground">Livres</p>
            </div>
            <div className="min-w-0 text-right">
              <p className="text-base font-extrabold leading-none tabular-nums text-foreground">{cheias}</p>
              <p className="mt-1 text-[9px] font-medium text-muted-foreground">Cheias</p>
            </div>
          </div>
        </section>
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
