import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { liberarAudio } from "@/lib/sons";
import { useApp } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { removerRackDoModeloOperacional } from "@/lib/caixas-import";
import { extrairSku } from "@/lib/sku";
import {
  agruparCaixas,
  aoMudarSyncCaixas,
  carregarCaixas,
  enviarPendentesCaixas,
  excluirRackCaixas,
  estaRetirada,
  estadoValidade,
  iniciarSyncCaixas,
  ouvirMudancasCaixas,
  ordemNatural,
  porValidade,
  resumoCaixas,
  rotuloValidade,
  salvarEspacoCaixa,
  STATUS_DISPONIVEL,
  STATUS_RETIRADA,
  type BlocoCaixa,
  type EspacoCaixa,
  type EstadoSync,
  type MudancaCaixa,
  type PosicaoCaixa,
} from "@/lib/caixas";
import { COLABORADORES } from "@/lib/colaboradores";
import {
  carregarStatusEspacosCaixas,
  contarEspacos,
  ouvirStatusEspacosCaixas,
  rotuloStatusEspacoCaixa,
  salvarStatusEspacoCaixa,
  type MapaStatusEspacos,
  type StatusFisicoCaixa,
} from "@/lib/caixas-espacos";


type Busca = { endereco?: string; edicao?: boolean; sku?: string };

export const Route = createFileRoute("/caixas-fechadas")({
  validateSearch: (search: Record<string, unknown>): Busca => ({
    ...(typeof search["endereco"] === "string" ? { endereco: search["endereco"] } : {}),
    ...(search["sku"] != null && String(search["sku"]).trim() ? { sku: String(search["sku"]).trim() } : {}),
    ...(search["edicao"] === true || search["edicao"] === "true" ? { edicao: true } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Porta-Palete — VD ROCCO" },
      {
        name: "description",
        content:
          "Mapa visual das caixas fechadas: 6 racks, 25 posições por rack e 6 espaços por posição, com bipagem e controle de validade em tempo real.",
      },
      { property: "og:title", content: "Porta-Palete — VD ROCCO" },
      {
        property: "og:description",
        content: "Endereçamento e controle de validade das caixas fechadas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CaixasFechadas,
});

/** Módulo temporariamente interditado: estrutura preservada, acesso bloqueado. */
function CaixasFechadasInterditado() {
  return (
    <AppShell title="Caixas Fechadas">
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card p-10 text-center">
        <AlertTriangle className="h-10 w-10 text-warning" />
        <h1 className="text-lg font-semibold">Módulo interditado</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          As Caixas Fechadas estão temporariamente indisponíveis. Todos os dados e
          a estrutura do módulo continuam preservados.
        </p>
      </div>
    </AppShell>
  );
}

const CORES: Record<string, string> = {
  vencido: "border-destructive bg-destructive/15",
  critico: "border-destructive/60 bg-destructive/5",
  atencao: "border-warning bg-warning/10",
  ok: "border-success/60 bg-success/5",
};

function corEspaco(e: EspacoCaixa) {
  const status = e.status.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Status operacional tem prioridade sobre a validade.
  if (status.startsWith("retir")) return "border-destructive/60 bg-destructive/10";
  if (!e.sku || status.startsWith("dispon")) return "border-success/60 bg-success/5";
  return CORES[estadoValidade(e.validade) ?? "ok"] ?? "border-success/60 bg-success/5";
}

function CaixasFechadas() {
  const { endereco: enderecoBuscado, edicao: edicaoBuscada, sku: skuBuscado } = Route.useSearch();
  const { pronto, carregar } = useApp();
  const produtos = useApp((s) => s.produtos);
  const [espacos, setEspacos] = useState<EspacoCaixa[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [termo, setTermo] = useState("");
  const [rackAtual, setRackAtual] = useState<string | null>(null);
  const [rackParaExcluir, setRackParaExcluir] = useState<string | null>(null);
  const [excluindoRack, setExcluindoRack] = useState(false);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  /** Dois toques: o 1º só seleciona, o 2º abre a bipagem/edição da posição. */
  const [aberta, setAberta] = useState<string | null>(null);
  const [edicao, setEdicao] = useState(false);
  const [painelValidade, setPainelValidade] = useState(false);
  const [statusEspacos, setStatusEspacos] = useState<MapaStatusEspacos>({});
  const [slotAberto, setSlotAberto] = useState<number | null>(null);
  const [sync, setSync] = useState<EstadoSync>("sincronizado");
  const gravacoes = useRef<Promise<unknown>>(Promise.resolve());
  const espacosRef = useRef<EspacoCaixa[]>([]);
  espacosRef.current = espacos;

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => aoMudarSyncCaixas(setSync), []);

  useEffect(() => {
    iniciarSyncCaixas();
    let vivo = true;

    const atualizarLista = (lista: EspacoCaixa[]) => {
      if (!vivo) return;
      setEspacos(lista);
      setCarregando(false);
    };

    void carregarCaixas().then(atualizarLista);

    // Atualização em tempo real: quando alguém marca uma caixa como Retirada
    // em outro celular, a sugestão FEFO muda sem precisar recarregar a página.
    const pararRealtime = ouvirMudancasCaixas((atualizado) => {
      setEspacos((lista) => lista.map((item) =>
        item.sheetRow === atualizado.sheetRow ? atualizado : item,
      ));
    });

    // Recuperação adicional ao voltar para a aba, inclusive se o Realtime
    // ficou desconectado enquanto o dispositivo estava em segundo plano.
    const atualizarAoVoltar = () => {
      if (document.visibilityState === "visible") {
        void carregarCaixas().then(atualizarLista);
      }
    };
    window.addEventListener("focus", atualizarAoVoltar);
    document.addEventListener("visibilitychange", atualizarAoVoltar);

    return () => {
      vivo = false;
      pararRealtime();
      window.removeEventListener("focus", atualizarAoVoltar);
      document.removeEventListener("visibilitychange", atualizarAoVoltar);
      void enviarPendentesCaixas().catch(() => {});
    };
  }, []);

  /**
   * Lista fixa de colaboradores do sistema.
   * A CONTA LOGADA NUNCA define o responsável: o nome é escolhido manualmente.
   */
  const nomesResponsaveis = COLABORADORES as readonly string[];


  const blocos = useMemo(() => agruparCaixas(espacos), [espacos]);
  const bloco = blocos.find((b) => b.rack === rackAtual) ?? blocos[0];
  const etiquetaRack = (rack: string) => {
    const valor = rack.trim().toUpperCase();
    return valor.startsWith("RACK") ? valor : `RACK ${valor}`;
  };
  const indice = blocos.findIndex((b) => b.rack === bloco?.rack);
  const resumo = useMemo(() => resumoCaixas(espacos), [espacos]);
  const statusDisponivel =
    espacos.find((e) => e.status.trim().toLowerCase().startsWith("dispon"))?.status ||
    STATUS_DISPONIVEL;
  const statusRetirado =
    espacos.find((e) => e.status.trim().toLowerCase().startsWith("retir"))?.status ||
    STATUS_RETIRADA;
  const descricoesPorSku = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of produtos) if (p.codigo && p.descricao) mapa.set(p.codigo.trim(), p.descricao);
    for (const espaco of espacos) {
      const sku = espaco.sku.trim();
      if (sku && espaco.descricao && !mapa.has(sku)) mapa.set(sku, espaco.descricao);
    }
    return mapa;
  }, [espacos, produtos]);

  /** Capacidade física de CADA espaço; carrega uma vez e depois só recebe deltas. */
  const totalEspacos = espacos.length;
  useEffect(() => {
    if (!totalEspacos) return undefined;
    let vivo = true;
    void carregarStatusEspacosCaixas(espacosRef.current).then((mapa) => {
      if (vivo) setStatusEspacos(mapa);
    });
    const parar = ouvirStatusEspacosCaixas((linha, status) =>
      setStatusEspacos((atual) => (atual[linha] === status ? atual : { ...atual, [linha]: status })),
    );
    return () => {
      vivo = false;
      parar();
    };
  }, [totalEspacos]);

  const resumoFisico = useMemo(() => contarEspacos(statusEspacos), [statusEspacos]);

  /** Altera a capacidade de um único espaço, sem tocar na caixa nem nos vizinhos. */
  const alterarStatusEspaco = useCallback((espaco: EspacoCaixa, status: StatusFisicoCaixa) => {
    setStatusEspacos((atual) => ({ ...atual, [espaco.sheetRow]: status }));
    void salvarStatusEspacoCaixa(espaco, status).catch((erro: unknown) =>
      toast.error(erro instanceof Error ? erro.message : "Falha ao salvar o status do espaço"),
    );
  }, []);

  useEffect(() => {
    if (!enderecoBuscado || !blocos.length) return;
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === enderecoBuscado));
    if (!alvo) return;
    setRackAtual(alvo.rack);
    if (edicaoBuscada) setEdicao(true);
    setSelecionada(enderecoBuscado);
    setAberta(enderecoBuscado);
    const posicaoAlvo = alvo.posicoes.find((p) => p.endereco === enderecoBuscado);
    const espacoAlvo = skuBuscado ? posicaoAlvo?.espacos.find((e) => e.sku.trim() === skuBuscado) : undefined;
    setSlotAberto(espacoAlvo?.slot ?? null);
    requestAnimationFrame(() => {
      document.getElementById(`cx-${enderecoBuscado}`)?.scrollIntoView({ block: "center" });
      if (espacoAlvo) requestAnimationFrame(() => document.getElementById(`cx-slot-${enderecoBuscado}-${espacoAlvo.slot}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    });
  }, [enderecoBuscado, edicaoBuscada, skuBuscado, blocos]);

  /**
   * Grava SOMENTE os campos da operação atual e atualiza apenas o registro
   * afetado — nada de recarregar planilha, mapa ou índices inteiros.
   */
  const aplicar = useCallback(
    (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => {
      setEspacos((lista) =>
        lista.map((item) => (item.sheetRow === espaco.sheetRow ? { ...item, ...mudanca } : item)),
      );
      gravacoes.current = gravacoes.current
        .then(() =>
          salvarEspacoCaixa(espaco, mudanca, { acao, de: espaco.sku || null }).then(
            (confirmado) => {
              setEspacos((lista) =>
                lista.map((item) => (item.sheetRow === confirmado.sheetRow ? confirmado : item)),
              );
            },
          ),
        )
        .catch((e: unknown) => {
          setEspacos((lista) =>
            lista.map((item) => (item.sheetRow === espaco.sheetRow ? espaco : item)),
          );
          toast.error(e instanceof Error ? e.message : "Falha ao salvar no banco");
        });
    },
    [],
  );

  const sincronizar = async () => {
    setSincronizando(true);
    try {
      const lista = await carregarCaixas();
      setEspacos(lista);
      toast.success(`Atualizado — ${lista.length} espaços.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar os dados");
    } finally {
      setSincronizando(false);
    }
  };

  const confirmarExclusaoRack = async () => {
    const rackExato = rackParaExcluir;
    if (!rackExato) return;

    setExcluindoRack(true);
    try {
      await gravacoes.current;
      const resultado = await excluirRackCaixas(rackExato);
      try {
        const linhasModelo = await removerRackDoModeloOperacional(rackExato);
        if (!linhasModelo) {
          toast.warning("SKUs limpos no banco, mas não encontrei linhas na planilha-modelo. Uma importação antiga pode trazer os códigos de volta.");
        }
      } catch (erroModelo) {
        toast.warning(
          erroModelo instanceof Error
            ? erroModelo.message
            : "SKUs limpos no banco, mas a planilha-modelo não foi atualizada.",
        );
      }
      setEspacos((lista) =>
        lista.map((item) =>
          item.rack === rackExato
            ? { ...item, sku: "", descricao: "", validade: null, status: STATUS_DISPONIVEL, responsavel: "" }
            : item,
        ),
      );
      setSelecionada(null);
      setAberta(null);
      setSlotAberto(null);
      toast.success(
        `${etiquetaRack(rackExato)} mantido. ${resultado.skus} SKUs e ${resultado.validades} validades limpos em ${resultado.posicoes} posições.`,
      );
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível limpar os produtos deste rack.");
    } finally {
      setExcluindoRack(false);
      setRackParaExcluir(null);
    }
  };

  const busca = termo.trim().toLowerCase();
  const resultados = useMemo(() => {
    if (!busca) return [];
    return espacos
      .filter(
        (e) =>
          e.endereco.toLowerCase().includes(busca) ||
          e.sku.includes(busca.replace(/\D/g, "")) ||
          e.descricao.toLowerCase().includes(busca),
      )
      .slice(0, 40);
  }, [espacos, busca]);

  // Sugestão FEFO: SKU exato, caixa disponível e validade cadastrada mais próxima.
  const sugestaoRetirada = useMemo(() => {
    const skuPesquisado = busca.replace(/\D/g, "");
    if (!skuPesquisado) return null;
    return espacos
      .filter(
        (e) =>
          e.sku.replace(/\D/g, "") === skuPesquisado &&
          Boolean(e.validade) &&
          !estaRetirada(e.status),
      )
      .sort((a, b) => (a.validade ?? "").localeCompare(b.validade ?? ""))[0] ?? null;
  }, [espacos, busca]);

  const irPara = (endereco: string) => {
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === endereco));
    setTermo("");
    if (alvo) setRackAtual(alvo.rack);
    setSelecionada(endereco);
    setAberta(endereco);
    requestAnimationFrame(() =>
      document.getElementById(`cx-${endereco}`)?.scrollIntoView({ block: "center" }),
    );
  };

  /** 1º toque seleciona; 2º toque na MESMA posição abre. Tocar num espaço abre direto nele. */
  const tocar = (endereco: string, slot?: number) => {
    if (slot !== undefined) {
      setSelecionada(endereco);
      setAberta(endereco);
      setSlotAberto(slot);
      return;
    }
    if (selecionada === endereco) setAberta(endereco);
    else {
      setSelecionada(endereco);
      setAberta(null);
    }
    setSlotAberto(null);
  };

  const posSel = bloco?.posicoes.find((p) => p.endereco === aberta) ?? null;

  return (
    <AppShell title="Porta-Palete">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" onPointerDown={liberarAudio}>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="SKU, descrição ou endereço (ex.: Rack3-2C)"
            className="h-11 pl-9"
          />
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant={edicao ? "default" : "secondary"}
            onClick={() => {
              liberarAudio();
              setEdicao((v) => !v);
              setSelecionada(null);
              setAberta(null);
            }}
          >
            {edicao ? <Pencil className="size-4" /> : <Eye className="size-4" />}
            {edicao ? "Editando" : "Visualizando"}
          </Button>
          <Button variant="outline" onClick={() => void sincronizar()} disabled={sincronizando}>
            {sincronizando ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 font-semibold",
            sync === "sincronizado"
              ? "border-success/50 text-success"
              : sync === "sincronizando"
                ? "border-warning/60 text-warning-foreground"
                : "border-destructive/60 text-destructive",
          )}
        >
          {sync === "sincronizado"
            ? "Sincronizado"
            : sync === "sincronizando"
              ? "Sincronizando..."
              : "Não sincronizado"}
        </span>
        <span className="text-muted-foreground">
          {resumo.ocupados} de {resumo.total} espaços ocupados
        </span>
        <span className="font-semibold text-success">{resumoFisico.livres} espaços livres</span>
        <span className="font-semibold text-warning-foreground">{resumoFisico.ocupadas} ocupadas</span>
        <span className="font-semibold text-destructive">{resumoFisico.cheias} cheias/bloqueadas</span>

        <button
          type="button"
          onClick={() => setPainelValidade((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 font-semibold"
        >
          <CalendarClock className="size-3.5 text-warning" />
          {resumo.vencidos} vencidos • {resumo.criticos} críticos • {resumo.atencao} atenção
        </button>
      </div>

      {painelValidade && <PainelValidade espacos={espacos} onIr={irPara} />}

      {sugestaoRetirada && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-primary">Sugestão de retirada · FEFO</p>
            <p className="mt-0.5 font-semibold">Posição {sugestaoRetirada.endereco} · espaço {sugestaoRetirada.slot}</p>
            <p className="text-xs text-muted-foreground">
              Validade mais próxima: {rotuloValidade(sugestaoRetirada.validade)}
            </p>
          </div>
          <Button size="sm" onClick={() => irPara(sugestaoRetirada.endereco)}>Abrir posição</Button>
        </div>
      )}

      {resultados.length > 0 && (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {resultados.map((e) => (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => irPara(e.endereco)}
                className={cn(
                  "flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent",
                  sugestaoRetirada?.sheetRow === e.sheetRow && "bg-primary/5",
                )}
              >
                <span className="font-mono text-sm font-semibold">{e.sku || "—"}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {e.descricao || "espaço vazio"}
                </span>
                {e.validade && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {rotuloValidade(e.validade)}
                  </span>
                )}
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
                {sugestaoRetirada?.sheetRow === e.sheetRow && (
                  <span className="shrink-0 rounded-md bg-primary px-2 py-1 text-[9px] font-bold text-primary-foreground">
                    RETIRAR
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {carregando ? (
        <div className="mt-10 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : !espacos.length ? (
        <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <AlertTriangle className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Nenhum espaço carregado ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Importe a planilha do Porta-Palete na aba Importações.
          </p>
          <Button className="mt-4" onClick={() => void sincronizar()} disabled={sincronizando}>
            {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Atualizar
          </Button>
        </div>
      ) : (
        <>
          <div className="sticky top-14 z-20 -mx-4 mt-3 mb-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
            <div className="flex gap-1 overflow-x-auto pb-1">
              {blocos.map((b) => (
                <button
                  key={b.rack}
                  onClick={() => {
                    setRackAtual(b.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                  className={cn(
                    "min-w-14 shrink-0 rounded-md border border-border px-2 py-1.5 font-mono text-xs font-bold",
                    b.rack === bloco?.rack ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  Rack {b.rack}
                </button>
              ))}
            </div>
          </div>

          {bloco && (
            <>
              <RackCaixas
                bloco={bloco}
                selecionada={selecionada}
                onSelecionar={tocar}
                statusEspacos={statusEspacos}
                edicao={edicao}
                onLimparRack={() => setRackParaExcluir(bloco.rack)}
              />
              <div className="mt-3 flex flex-wrap justify-between gap-2">
                <Button
                  variant="secondary"
                  disabled={indice <= 0}
                  onClick={() => {
                    setRackAtual(blocos[indice - 1]!.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                >
                  <ChevronLeft className="size-4" /> Anterior
                </Button>
                <Button
                  variant="secondary"
                  disabled={indice >= blocos.length - 1}
                  onClick={() => {
                    setRackAtual(blocos[indice + 1]!.rack);
                    setSelecionada(null);
                    setAberta(null);
                  }}
                >
                  Próximo <ChevronRight className="size-4" />
                </Button>
              </div>
            </>
          )}
        </>
      )}

      <Dialog
        open={Boolean(posSel)}
        onOpenChange={(aberta) => {
          if (!aberta) {
            setAberta(null);
            setSlotAberto(null);
          }
        }}
      >
        {posSel && (
          <DialogContent
            className="max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto rounded-lg p-4 sm:p-6"
            onOpenAutoFocus={(evento) => evento.preventDefault()}
          >
            <DialogHeader className="pr-8 text-left">
              <DialogDescription className="font-semibold uppercase">
                Rack {posSel.rack} · Linha {posSel.linha} · Coluna {posSel.coluna}
              </DialogDescription>
              <DialogTitle className="text-2xl">Posição {posSel.endereco}</DialogTitle>
            </DialogHeader>
            <PainelPosicaoCaixa
              key={posSel.endereco}
              pos={posSel}
              edicao={edicao}
              nomes={nomesResponsaveis}
              descricoesPorSku={descricoesPorSku}
              statusDisponivel={statusDisponivel}
              statusRetirado={statusRetirado}
              statusEspacos={statusEspacos}
              slotAberto={slotAberto}
              onStatusEspaco={alterarStatusEspaco}
              onAplicar={aplicar}
            />
          </DialogContent>
        )}
      </Dialog>

      <Dialog
        open={rackParaExcluir !== null}
        onOpenChange={(aberto) => {
          if (!aberto && !excluindoRack) setRackParaExcluir(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="size-5 text-destructive" />
              Limpar produtos do {rackParaExcluir ? etiquetaRack(rackParaExcluir) : "rack"}?
            </DialogTitle>
            <DialogDescription>
              Serão apagados os SKUs, descrições e validades deste rack. O rack, as linhas,
              as colunas, as posições e os estados físicos permanecerão no mapa.
              Os demais racks não serão alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={excluindoRack} onClick={() => setRackParaExcluir(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={excluindoRack}
              onClick={() => void confirmarExclusaoRack()}
            >
              {excluindoRack ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              {excluindoRack ? "Limpando..." : "Confirmar exclusão"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </AppShell>
  );
}

function PainelValidade({
  espacos,
  onIr,
}: {
  espacos: EspacoCaixa[];
  onIr: (endereco: string) => void;
}) {
  const [rack, setRack] = useState("");
  const racks = useMemo(
    () => [...new Set(espacos.map((e) => e.rack))].sort(ordemNatural),
    [espacos],
  );
  const lista = useMemo(
    () => porValidade(espacos).filter((e) => !rack || e.rack === rack).slice(0, 80),
    [espacos, rack],
  );
  return (
    <section className="mt-3 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
        <h2 className="mr-2 text-sm font-semibold">Controle de validade</h2>
        <button
          onClick={() => setRack("")}
          className={cn(
            "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
            !rack && "border-primary text-primary",
          )}
        >
          todos
        </button>
        {racks.map((r) => (
          <button
            key={r}
            onClick={() => setRack(r)}
            className={cn(
              "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
              rack === r && "border-primary text-primary",
            )}
          >
            {r}
          </button>
        ))}
      </header>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {lista.map((e) => {
          const estado = estadoValidade(e.validade);
          return (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => onIr(e.endereco)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent"
              >
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold",
                    estado === "vencido"
                      ? "bg-destructive/15 text-destructive"
                      : estado === "critico"
                        ? "bg-destructive/10 text-destructive"
                        : estado === "atencao"
                          ? "bg-warning/15 text-warning-foreground"
                          : "bg-muted text-muted-foreground",
                  )}
                >
                  {rotuloValidade(e.validade)}
                </span>
                <span className="font-mono text-sm font-semibold">{e.sku}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {e.descricao}
                </span>
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
              </button>
            </li>
          );
        })}
        {!lista.length && (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">
            Nenhum produto com validade informada.
          </li>
        )}
      </ul>
    </section>
  );
}

function RackCaixas({
  bloco,
  selecionada,
  onSelecionar,
  statusEspacos,
  edicao,
  onLimparRack,
}: {
  bloco: BlocoCaixa;
  selecionada: string | null;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
  edicao: boolean;
  onLimparRack: () => void;
}) {
  const ocupadas = bloco.posicoes.filter((p) => p.espacos.some((e) => e.sku)).length;
  return (
    <section className="rack2-shell">
      <header className="rack2-header">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[.22em] text-muted-foreground uppercase">Estrutura de armazenagem</p>
          <h2 className="mt-1 text-2xl leading-none font-black tracking-tight uppercase">RACK {String(bloco.rack).padStart(2, "0")}</h2>
          <p className="mt-1.5 font-mono text-[11px] font-semibold text-muted-foreground">
            {ocupadas} de {bloco.posicoes.length} posições com produto
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <span className="block text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Capacidade ocupada</span>
            <span className="font-mono text-lg font-bold">{bloco.posicoes.length ? Math.round((ocupadas / bloco.posicoes.length) * 100) : 0}%</span>
          </div>
          {edicao && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={`Limpar SKUs e validades do Rack ${bloco.rack}`}
              title="Limpar SKUs e validades deste rack"
              onClick={onLimparRack}
            >
              <Trash2 className="size-5" />
            </Button>
          )}
        </div>
      </header>

      <div className="rack2-legend" aria-label="Legenda do porta-palete">
        <span><i className="rack2-dot rack2-dot-occupied" />Com produto</span>
        <span><i className="rack2-dot rack2-dot-empty" />Posição livre</span>
        <span><i className="rack2-dot rack2-dot-alert" />Validade em atenção</span>
        <span className="ml-auto text-muted-foreground">Toque uma vez para selecionar · duas para abrir</span>
      </div>

      <div className="rack2-viewport">
        <div
          className="rack2-grid"
          style={{ gridTemplateColumns: `3.35rem repeat(${bloco.colunas.length}, minmax(8.2rem, 9rem))` }}
        >
          <span className="rack2-corner" />
          {bloco.colunas.map((c) => (
            <span key={c} className="rack2-column-label">{c}</span>
          ))}
          {bloco.linhas.map((l) => (
            <LinhaCaixas
              key={l.linha}
              linha={l.linha}
              colunas={bloco.colunas}
              posicoes={l.posicoes}
              selecionada={selecionada}
              onSelecionar={onSelecionar}
              statusEspacos={statusEspacos}
            />
          ))}
        </div>
      </div>
      <p className="rack2-footnote">A caixa representa a posição completa. Os seis compartimentos internos são detalhados ao abrir a posição.</p>
    </section>
  );
}

function LinhaCaixas({
  linha,
  colunas,
  posicoes,
  selecionada,
  onSelecionar,
  statusEspacos,
}: {
  linha: string;
  colunas: string[];
  posicoes: PosicaoCaixa[];
  selecionada: string | null;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
}) {
  return (
    <>
      <span className="rack2-level-label">
        <span>NÍVEL</span>
        <strong>{String(linha).padStart(2, "0")}</strong>
      </span>
      {colunas.map((c) => {
        const pos = posicoes.find((p) => p.coluna === c);
        if (!pos) return <div key={c} className="rack2-empty-bay" aria-hidden="true" />;
        return (
          <CelulaCaixa
            key={c}
            pos={pos}
            selecionada={selecionada === pos.endereco}
            onSelecionar={onSelecionar}
            statusEspacos={statusEspacos}
          />
        );
      })}
    </>
  );
}

/** A posição fica integrada à estrutura; os indicadores mostram os seis espaços internos. */
/** Posição de armazenagem: carga apoiada em palete, dentro do vão metálico. */
function CelulaCaixa({
  pos,
  selecionada,
  onSelecionar,
  statusEspacos,
}: {
  pos: PosicaoCaixa;
  selecionada: boolean;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
}) {
  const ocupados = pos.espacos.filter((e) => e.sku);
  const pior = ocupados.reduce<string | null>((acc, e) => {
    const estado = estadoValidade(e.validade);
    const peso = { vencido: 3, critico: 2, atencao: 1, ok: 0 } as Record<string, number>;
    if (!estado) return acc;
    return !acc || (peso[estado] ?? 0) > (peso[acc] ?? 0) ? estado : acc;
  }, null);
  const principal = ocupados[0];
  const fisicosOcupados = pos.espacos.filter((e) => (statusEspacos[e.sheetRow] ?? "livre") !== "livre").length;

  return (
    <button
      id={`cx-${pos.endereco}`}
      type="button"
      onClick={() => onSelecionar(pos.endereco)}
      aria-label={`Posição ${pos.endereco}, ${ocupados.length} de 6 espaços com SKU`}
      aria-pressed={selecionada}
      className={cn(
        "rack2-bay rack2-bay-real",
        ocupados.length ? "rack2-bay-filled" : "rack2-bay-free",
        pior && pior !== "ok" && `rack2-bay-${pior}`,
        selecionada && "rack2-bay-selected",
      )}
    >
      <span className="rack2-location-tag">
        <strong>{pos.endereco}</strong>
        <span>{ocupados.length}/6</span>
      </span>
      <span className="rack2-load-area">
        {principal ? (
          <span className="rack2-carton-real">
            <span className="rack2-carton-flap" />
            <span className="rack2-carton-code">{principal.sku}</span>
            <span className="rack2-carton-caption">{principal.descricao || "Produto cadastrado"}</span>
            <span className="rack2-slot-indicators" aria-label={`${ocupados.length} de 6 espaços preenchidos`}>
              {Array.from({ length: 6 }, (_, index) => {
                const espaco = pos.espacos.find((item) => item.slot === index + 1);
                const temSku = Boolean(espaco?.sku);
                const fisico = espaco ? statusEspacos[espaco.sheetRow] ?? "livre" : "livre";
                return <i key={index} className={cn("rack2-slot", temSku ? "rack2-slot-used" : "rack2-slot-free", fisico === "cheia" && "rack2-slot-full", fisico === "ocupada" && "rack2-slot-physical")} />;
              })}
            </span>
          </span>
        ) : (
          <span className="rack2-empty-load"><strong>VÃO LIVRE</strong><small>Sem carga armazenada</small></span>
        )}
      </span>
      <span className="rack2-pallet-base" aria-hidden="true"><i /><i /><i /></span>
      <span className="rack2-bay-meta">{fisicosOcupados} espaços físicos ocupados · tocar para detalhes</span>
    </button>
  );
}

/** Painel de operação: cada espaço com validade, status próprio e retirada/reposição. */
function PainelPosicaoCaixa({
  pos,
  edicao,
  nomes,
  descricoesPorSku,
  statusDisponivel,
  statusRetirado,
  statusEspacos,
  slotAberto,
  onStatusEspaco,
  onAplicar,
}: {
  pos: PosicaoCaixa;
  edicao: boolean;
  /** lista fixa de colaboradores do sistema */
  nomes: readonly string[];
  descricoesPorSku: ReadonlyMap<string, string>;
  statusDisponivel: string;
  statusRetirado: string;
  statusEspacos: MapaStatusEspacos;
  slotAberto: number | null;
  onStatusEspaco: (espaco: EspacoCaixa, status: StatusFisicoCaixa) => void;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
}) {
  const ocupados = pos.espacos.filter((e) => e.sku).length;
  const primeiroSlotVazio = pos.espacos.find((e) => e.slot <= 6 && !e.sku)?.slot ?? null;
  /** quem fez fisicamente a alteração — escolhido manualmente, nunca a conta logada */
  const [responsavel, setResponsavel] = useState("");

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {ocupados}/6 SKUs cadastrados nesta posição
      </p>

      {edicao && (
        <div className="mt-2">
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="shrink-0 font-semibold uppercase">Quem realizou a retirada?</span>
            <select
              value={responsavel}
              onChange={(ev) => setResponsavel(ev.target.value)}
              className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
            >
              <option value="">Selecione o colaborador</option>
              {nomes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <ul className="mt-2 max-h-[45vh] space-y-1.5 overflow-y-auto">
        {pos.espacos.map((e) => {
          const estado = estadoValidade(e.validade);
          const fisico = statusEspacos[e.sheetRow] ?? "livre";
          const retirado = estaRetirada(e.status);
          return (
            <li
              key={e.sheetRow}
              id={`cx-slot-${pos.endereco}-${e.slot}`}
              className={cn(
                "rounded-lg border px-2 py-1.5",
                corEspaco(e),
                slotAberto === e.slot && "ring-2 ring-primary",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-secondary text-[10px] font-bold">
                  {e.slot}
                </span>
                <div className="min-w-0 flex-1">
                  {e.sku ? (
                    <>
                      <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                        {e.sku}
                        {retirado && (
                          <span className="rounded bg-muted px-1 text-[9px] font-semibold uppercase">
                            retirado
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {e.descricao || "Produto"}
                      </p>
                      {e.responsavel && (
                        <p className="text-[10px] text-muted-foreground">Por {e.responsavel}</p>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">sem caixa</span>
                  )}
                </div>
                {e.sku && edicao && (
                  <Button
                    size="sm"
                    variant={retirado ? "secondary" : "default"}
                    className="h-8 shrink-0 px-3 text-[11px]"
                    onClick={() => {
                      // reposição não registra responsável — o nome só existe na retirada
                      if (retirado) {
                        onAplicar(
                          e,
                          { status: statusDisponivel, responsavel: "" },
                          "Reposição em Caixas Fechadas",
                        );
                        return;
                      }
                      if (!responsavel) {
                        toast.error("Selecione quem realizou a retirada.");
                        return;
                      }
                      onAplicar(
                        e,
                        { status: statusRetirado, responsavel },
                        "Retirada em Caixas Fechadas",
                      );
                    }}
                  >
                    {retirado ? "Repor" : "Retirar"}
                  </Button>
                )}
                {e.sku && edicao && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Excluir caixa do espaço ${e.slot}`}
                    title="Excluir caixa deste espaço"
                    onClick={() => {
                      onAplicar(
                        e,
                        { sku: "", descricao: "", validade: null, status: statusDisponivel, responsavel: "" },
                        "Exclusão rápida no Porta-Palete",
                      );
                      toast.success(`Espaço ${e.slot} esvaziado.`, {
                        action: { label: "Desfazer", onClick: () => onAplicar({ ...e, sku: "" }, { sku: e.sku, descricao: e.descricao, validade: e.validade, status: e.status, responsavel: e.responsavel }, "Desfazer exclusão no Porta-Palete") },
                      });
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>

              {edicao && (e.sku || (e.slot <= 6 && ocupados < 6)) && (
                <EditorSku
                  espaco={e}
                  descricaoConhecida={(sku) => descricoesPorSku.get(sku) ?? ""}
                  onAplicar={onAplicar}
                  autoFocus={e.slot === primeiroSlotVazio}
                  proximoSlot={pos.espacos.find((item) => item.slot > e.slot && item.slot <= 6 && !item.sku)?.slot ?? null}
                />
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {edicao ? (
                  e.sku ? <EditorValidade espaco={e} onAplicar={onAplicar} /> : null
                ) : (
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                    Validade {rotuloValidade(e.validade) || "—"}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-2 text-[11px] text-muted-foreground">
        Cada operação altera somente o espaço escolhido. O endereço permanece vinculado à linha
        da planilha importada.
      </p>
    </div>
  );
}

function EditorSku({
  espaco,
  descricaoConhecida,
  onAplicar,
  autoFocus = false,
  proximoSlot,
}: {
  espaco: EspacoCaixa;
  descricaoConhecida: (sku: string) => string;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
  autoFocus?: boolean;
  proximoSlot: number | null;
}) {
  const [sku, setSku] = useState(espaco.sku);
  const [validade, setValidade] = useState(rotuloValidade(espaco.validade));
  const [etapaValidade, setEtapaValidade] = useState(false);
  const [validandoSku, setValidandoSku] = useState(false);
  const [anoSeletor, setAnoSeletor] = useState(new Date().getFullYear());
  const validadeRef = useRef<HTMLInputElement>(null);
  const skuRef = useRef<HTMLInputElement>(null);
  const timerBipagem = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setSku(espaco.sku);
    setValidade(rotuloValidade(espaco.validade));
    setEtapaValidade(false);
  }, [espaco.sku, espaco.validade]);
  useEffect(() => () => {
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
  }, []);

  const valor = sku.trim();
  const abrirValidade = () => {
    if (!sku.trim() || etapaValidade) return;
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
    setEtapaValidade(true);
    requestAnimationFrame(() => validadeRef.current?.focus());
  };
  const digitarSku = (texto: string) => {
    const limpo = texto.replace(/\D/g, "").slice(0, 30);
    setSku(limpo);
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
    if (!espaco.sku && limpo.length >= 5) {
      timerBipagem.current = setTimeout(() => {
        setEtapaValidade(true);
        requestAnimationFrame(() => validadeRef.current?.focus());
      }, 280);
    }
  };
  const formatarValidade = (texto: string) => {
    const digitos = texto.replace(/\D/g, "").slice(0, 6);
    return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
  };
  const validarSkuNaBase = async (entrada: string) => {
    // Leitor pode enviar o código de barras completo; no sistema, a chave é o SKU extraído.
    const sku = extrairSku(entrada);
    if (!sku) throw new Error("Código inválido. Não foi possível identificar o SKU.");
    const { data: fonte, error: erroFonte } = await supabase
      .from("fontes")
      .select("ativa")
      .eq("id", "base_geral")
      .maybeSingle();
    if (erroFonte) throw new Error(`Falha ao consultar a Base Geral: ${erroFonte.message}`);
    if (!fonte?.ativa)
      throw new Error("A Base Geral não está ativa. Importe a Base Geral antes de cadastrar SKUs.");
    const { data: produto, error } = await supabase
      .from("produtos")
      .select("sku")
      .eq("sku", sku)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Falha ao consultar o SKU na Base Geral: ${error.message}`);
    if (!produto)
      throw new Error(`SKU ${sku} não existe na Base Geral. Cadastro bloqueado.`);
    return sku;
  };

  const salvarNovo = async () => {
    const match = validade.match(/^(0[1-9]|1[0-2])\/(20\d{2})$/);
    if (!valor) { toast.error("Bipe ou informe o SKU."); return; }
    if (!match) { toast.error("Validade inválida. Use MM/AAAA."); return; }
    setValidandoSku(true);
    try {
      const skuConfirmado = await validarSkuNaBase(valor);
      const iso = `${match[2]}-${match[1]}-01`;
      onAplicar(
        espaco,
        { sku: skuConfirmado, descricao: descricaoConhecida(skuConfirmado), validade: iso },
        "Inclusão de SKU com validade no Porta-Palete",
      );
      setSku("");
      setValidade("");
      setEtapaValidade(false);
      requestAnimationFrame(() => {
        const proximo = proximoSlot
          ? document.querySelector<HTMLInputElement>(`[data-bipagem-slot="${proximoSlot}"]`)
          : null;
        proximo?.focus({ preventScroll: false });
        proximo?.select();
        if (!proximo) toast.success("Posição completa: limite de 6 SKUs atingido.");
      });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Falha ao validar o SKU na Base Geral.");
    } finally {
      setValidandoSku(false);
    }
  };

  const salvarEdicao = async () => {
    if (!valor) {
      onAplicar(espaco, { sku: "", descricao: "" }, "Remoção de SKU no Porta-Palete");
      return;
    }
    if (valor === espaco.sku) return;
    setValidandoSku(true);
    try {
      const skuConfirmado = await validarSkuNaBase(valor);
      onAplicar(espaco, { sku: skuConfirmado, descricao: descricaoConhecida(skuConfirmado) }, "Alteração de SKU no Porta-Palete");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Falha ao validar o SKU na Base Geral.");
    } finally {
      setValidandoSku(false);
    }
  };

  return (
    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(110px,0.8fr)_auto] items-center gap-2">
      <Input
        ref={skuRef}
        value={sku}
        inputMode="numeric"
        data-bipagem-slot={espaco.slot}
        autoFocus={autoFocus && !espaco.sku}
        onChange={(evento) => digitarSku(evento.target.value)}
        onKeyDown={(evento) => {
          if (evento.key !== "Enter") return;
          evento.preventDefault();
          if (espaco.sku) {
            if (valor !== espaco.sku) void salvarEdicao();
            return;
          }
          if (!valor) return;
          abrirValidade();
        }}
        className="h-9 font-mono text-xs"
        placeholder="Bipe o SKU"
        disabled={validandoSku || (!espaco.sku && etapaValidade)}
      />
      {!espaco.sku ? (
        <span className="truncate text-[11px] text-muted-foreground">
          {etapaValidade ? "Validade pendente" : "Aguardando SKU"}
        </span>
      ) : (
        <span className="truncate text-[11px] text-muted-foreground">Validade {rotuloValidade(espaco.validade) || "—"}</span>
      )}
      {!espaco.sku ? (
        <span className="text-[10px] text-muted-foreground">Obrigatória</span>
      ) : (
        <span className="text-[10px] text-muted-foreground">Edição automática</span>
      )}
      {!espaco.sku && etapaValidade && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`validade-titulo-${espaco.slot}`}
            className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-4 shadow-xl"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-2 top-2 h-9 w-9 rounded-full"
              aria-label="Cancelar cadastro e fechar validade"
              title="Sair sem cadastrar este SKU"
              disabled={validandoSku}
              onClick={() => {
                if (timerBipagem.current) clearTimeout(timerBipagem.current);
                setEtapaValidade(false);
                setSku("");
                setValidade("");
                requestAnimationFrame(() => skuRef.current?.focus());
                toast.info("Cadastro cancelado. Nenhum SKU foi salvo.");
              }}
            >
              <X className="h-4 w-4" />
            </Button>
            <h3 id={`validade-titulo-${espaco.slot}`} className="pr-10 text-base font-semibold">Validade do produto</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              SKU {valor} • informe o mês e o ano para continuar a bipagem
            </p>
            <Input
              ref={validadeRef}
              value={validade}
              inputMode="numeric"
              onChange={(evento) => {
                const formatada = formatarValidade(evento.target.value);
                setValidade(formatada);
                const partes = formatada.match(/^\d{2}\/(20\d{2})$/);
                if (partes) setAnoSeletor(Number(partes[1]));
              }}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  void salvarNovo();
                }
              }}
              className="mt-4 h-12 text-center font-mono text-lg font-semibold"
              placeholder="MM/AAAA"
              aria-label="Validade MM/AAAA"
            />
            <div className="mt-4">
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground">
                Ou selecione pelos números
                <select
                  value={anoSeletor}
                  onChange={(evento) => {
                    const novoAno = Number(evento.target.value);
                    setAnoSeletor(novoAno);
                    const mesAtual = validade.match(/^(0[1-9]|1[0-2])\//)?.[1];
                    if (mesAtual) setValidade(`${mesAtual}/${novoAno}`);
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm font-semibold text-foreground"
                >
                  {Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 1 + i).map((ano) => (
                    <option key={ano} value={ano}>{ano}</option>
                  ))}
                </select>
              </label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {MESES.map((mes) => (
                  <button
                    key={mes}
                    type="button"
                    onClick={() => setValidade(`${mes}/${anoSeletor}`)}
                    className={cn(
                      "rounded-md border py-2 font-mono text-sm font-semibold",
                      validade.startsWith(`${mes}/`) ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent",
                    )}
                  >
                    {mes}
                  </button>
                ))}
              </div>
            </div>
            <Button className="mt-4 h-11 w-full" onClick={() => void salvarNovo()} disabled={validandoSku}>
              {validandoSku ? "Validando SKU..." : "Confirmar validade"}
            </Button>
          </section>
        </div>
      )}
    </div>
  );
}

/** Meses apenas em número: 01 a 12. */
const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/** Validade em MÊS + ANO — sem dia, sem calendário; grava só a validade. */
function EditorValidade({
  espaco,
  onAplicar,
}: {
  espaco: EspacoCaixa;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 12 }, (_, i) => anoAtual - 1 + i);
  const [ano, setAno] = useState(() => Number(espaco.validade?.slice(0, 4)) || anoAtual);

  const escolher = (mes: number) => {
    setAberto(false);
    const iso = `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
    if (iso === espaco.validade) return;
    onAplicar(espaco, { validade: iso }, "Alteração de validade em Caixas Fechadas");
  };

  return (
    <span className="flex items-center gap-1">
      <CalendarClock className="size-3.5 text-muted-foreground" />
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={`Validade do espaço ${espaco.slot}`}
        className="h-8 rounded-md border border-border bg-background px-2 font-mono text-xs font-semibold"
      >
        {rotuloValidade(espaco.validade) || "MM/AAAA"}
      </button>
      {/* diálogo em tela cheia: nunca é cortado pelo container que rola */}
      {aberto && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setAberto(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl border border-border bg-card p-4 shadow-xl"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Validade (mês/ano)</p>
              <Button variant="ghost" size="icon" onClick={() => setAberto(false)} aria-label="Fechar">
                <X className="size-4" />
              </Button>
            </div>
            <label className="mt-3 block text-[11px] font-semibold text-muted-foreground uppercase">
              Ano
              <select
                value={ano}
                onChange={(ev) => setAno(Number(ev.target.value))}
                className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm font-semibold text-foreground"
              >
                {anos.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-3 text-[11px] font-semibold text-muted-foreground uppercase">Mês</p>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {MESES.map((m, i) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => escolher(i)}
                  className="rounded-md border border-border py-2 font-mono text-sm font-semibold hover:bg-accent"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
