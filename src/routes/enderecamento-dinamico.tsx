import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Box, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  buscarNoDinamico,
  criarIndiceEnderecamentoDinamico,
  novoRackDinamico,
  redimensionarRack,
  rotuloColuna,
  sequenciaPosicoes,
  statusPosicao,
  type ConfiguracaoRackDinamico,
  type PosicaoDinamica,
  type RackDinamico,
} from "@/lib/enderecamento-dinamico";
import {
  aoMudarEstadoSync,
  excluirRackDinamicoCloud,
  ouvirRacksDinamicosCloud,
  salvarPosicaoDinamicaCloud,
  salvarRackDinamicoCloud,
  type EstadoSync,
} from "@/lib/enderecamento-dinamico-cloud";
import { extrairSku } from "@/lib/sku";
import { liberarAudio, somErro, somSucesso } from "@/lib/sons";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";


type EnderecamentoDinamicoSearch = { rack?: string; pos?: string };

export const Route = createFileRoute("/enderecamento-dinamico")({
  validateSearch: (search: Record<string, unknown>): EnderecamentoDinamicoSearch => ({
    ...(typeof search["rack"] === "string" ? { rack: search["rack"] } : {}),
    ...(typeof search["pos"] === "string" ? { pos: search["pos"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Endereçamento Auxiliar — VD ROCCO LITORAL" },
      { name: "description", content: "Crie racks-guia configuráveis com endereçamento horizontal ou vertical, sem alterar os dados oficiais." },
      { property: "og:title", content: "Endereçamento Auxiliar — VD ROCCO LITORAL" },
      { property: "og:description", content: "Área local e independente para criar e operar racks-guia configuráveis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EnderecamentoDinamico,
});

const configuracaoInicial: ConfiguracaoRackDinamico = {
  nome: "",
  linhas: 6,
  colunas: 3,
  direcao: "horizontal",
};

function EnderecamentoDinamico() {
  const busca = Route.useSearch();
  const { pronto, carregar, produtos, materiais } = useApp();
  const [racks, setRacks] = useState<RackDinamico[]>([]);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [formulario, setFormulario] = useState<ConfiguracaoRackDinamico>(configuracaoInicial);
  const [editando, setEditando] = useState<RackDinamico | null>(null);
  const [dialogo, setDialogo] = useState<"criar" | "editar" | null>(null);
  const [excluir, setExcluir] = useState<RackDinamico | null>(null);
  const [confirmarReducao, setConfirmarReducao] = useState<{ rack: RackDinamico; removidas: number } | null>(null);
  const [termoBusca, setTermoBusca] = useState("");
  const [foco, setFoco] = useState<{ rack: string; pos: string } | null>(null);
  const [sync, setSync] = useState<EstadoSync>("sincronizando");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => aoMudarEstadoSync(setSync), []);

  useEffect(() => {
    return ouvirRacksDinamicosCloud((dados) => {
      setRacks(dados);
      setSelecionado((atual) => {
        if (busca.rack && dados.some((rack) => rack.id === busca.rack)) return busca.rack;
        if (atual && dados.some((rack) => rack.id === atual)) return atual;
        return dados[0]?.id ?? null;
      });
      setCarregando(false);
    });
  }, [busca.rack]);


  const rack = racks.find((item) => item.id === selecionado) ?? null;
  const descPorSku = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const produto of produtos) mapa.set(produto.codigo, produto.descricao);
    for (const material of materiais) mapa.set(material.sku, material.descricao);
    return mapa;
  }, [produtos, materiais]);

  // Índice recriado apenas quando os racks mudam — a digitação só filtra o índice.
  const indice = useMemo(() => criarIndiceEnderecamentoDinamico(racks), [racks]);
  const resultados = useMemo(() => buscarNoDinamico(indice, termoBusca), [indice, termoBusca]);

  const resumo = useMemo(() => {
    let livres = 0, ocupadas = 0, cheias = 0;
    for (const item of racks)
      for (const posicao of item.posicoes) {
        const s = statusPosicao(posicao);
        if (s === "cheia") cheias += 1;
        else if (s === "ocupada") ocupadas += 1;
        else livres += 1;
      }
    return { livres, ocupadas, cheias, total: livres + ocupadas + cheias };
  }, [racks]);

  const salvarRack = async (alvo: RackDinamico) => {
    try {
      await salvarRackDinamicoCloud(alvo, racks);
      return true;
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar no banco central");
      return false;
    }
  };

  const salvarPosicao = async (alvo: RackDinamico, posicao: PosicaoDinamica) => {
    try {
      await salvarPosicaoDinamicaCloud(alvo, posicao, racks);
      return true;
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar no banco central");
      return false;
    }
  };


  const abrirCriacao = () => {
    setFormulario(configuracaoInicial);
    setEditando(null);
    setDialogo("criar");
  };

  const abrirEdicao = (alvo: RackDinamico) => {
    setFormulario({ nome: alvo.nome, linhas: alvo.linhas, colunas: alvo.colunas, direcao: alvo.direcao });
    setEditando(alvo);
    setDialogo("editar");
  };

  const aplicarFormulario = async (ignorarPerda = false): Promise<void> => {
    const nome = formulario.nome.trim();
    if (!nome) {
      toast.error("Informe o nome do rack.");
      return;
    }
    if (formulario.linhas < 1 || formulario.linhas > 100 || formulario.colunas < 1 || formulario.colunas > 52) {
      toast.error("Use de 1 a 100 linhas e de 1 a 52 colunas.");
      return;
    }

    if (!editando) {
      const novo = novoRackDinamico({ ...formulario, nome });
      if (!(await salvarRack(novo))) return;
      setSelecionado(novo.id);
      setDialogo(null);
      toast.success(`${novo.nome} criado`);
      return;
    }

    const alteracao = redimensionarRack(editando, { ...formulario, nome });
    if (alteracao.removidasPreenchidas.length && !ignorarPerda) {
      setConfirmarReducao({ rack: alteracao.rack, removidas: alteracao.removidasPreenchidas.length });
      setDialogo(null);
      return;
    }
    if (!(await salvarRack(alteracao.rack))) return;
    setDialogo(null);
    setConfirmarReducao(null);
    toast.success("Rack atualizado");

  };

  return (
    <AppShell title="Endereçamento Auxiliar">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="max-w-2xl text-sm text-muted-foreground">
            Racks compartilhados entre aparelhos. Nada nesta área altera o mapa, o estoque ou as planilhas oficiais.
          </p>
          <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            sync === "sincronizado" ? "bg-emerald-500/10 text-emerald-600"
              : sync === "sincronizando" ? "bg-amber-500/10 text-amber-600"
              : "bg-destructive/10 text-destructive"}`}>
            <span className="size-1.5 rounded-full bg-current" />
            {sync === "sincronizado" ? "Sincronizado" : sync === "sincronizando" ? "Sincronizando..." : "Sem conexão"}
          </span>

        </div>
        <Button onClick={abrirCriacao} className="shrink-0">
          <Plus className="size-4" /> Criar rack
        </Button>
      </div>

      {carregando ? (
        <p className="mt-8 text-sm text-muted-foreground">Carregando racks locais...</p>
      ) : racks.length === 0 ? (
        <div className="mt-8 border-y border-border py-12 text-center">
          <Box className="mx-auto size-8 text-muted-foreground" />
          <h3 className="mt-3 font-semibold">Nenhum rack auxiliar criado</h3>
          <p className="mt-1 text-sm text-muted-foreground">Crie o primeiro layout para iniciar seu guia operacional.</p>
          <Button onClick={abrirCriacao} className="mt-5"><Plus className="size-4" /> Criar rack</Button>
        </div>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={termoBusca}
                onChange={(e) => setTermoBusca(e.target.value)}
                placeholder="Buscar rack, SKU, descrição ou posição..."
                className="pl-9 pr-9"
              />
              {termoBusca && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setTermoBusca("")}
                  title="Limpar busca"
                >
                  <X className="size-3.5" /><span className="sr-only">Limpar busca</span>
                </Button>
              )}
            </div>
          </div>
          {termoBusca.trim() && (
            <div className="mt-3 rounded-lg border border-border bg-card p-3">
              {resultados.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nada encontrado no Endereçamento Auxiliar para “{termoBusca}”.
                </p>
              ) : (
                <ul className="space-y-2">
                  {resultados.map((item) => (
                    <li key={item.sku} className="rounded-md border border-border/70 p-2">
                      <p className="font-mono text-sm font-bold">
                        {item.sku}
                        <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">
                          {item.descricao || "Sem descrição"}
                        </span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {item.locais.map((local) => (
                          <button
                            key={`${local.rackId}-${local.posicaoId}`}
                            onClick={() => {
                              setSelecionado(local.rackId);
                              setFoco({ rack: local.rackId, pos: local.posicaoId });
                            }}
                            className="rounded-md bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
                          >
                            {local.rackNome} — Linha {local.linha} — Coluna {local.colunaRotulo}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
            {racks.map((item) => (
              <Button
                key={item.id}
                variant={item.id === rack?.id ? "default" : "outline"}
                onClick={() => setSelecionado(item.id)}
                className="shrink-0"
              >
                {item.nome}
              </Button>
            ))}
          </div>
          <div className="mb-3 flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-muted px-2.5 py-1">{resumo.total} posições</span>
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-emerald-600">{resumo.livres} livres</span>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">{resumo.ocupadas} ocupadas</span>
            <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-destructive">{resumo.cheias} cheias</span>
          </div>
          {rack && (
            <section className="mt-3 rounded-lg border border-border bg-card">
              <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-3 py-3 sm:flex sm:justify-between">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-bold">{rack.nome}</h3>
                  <p className="text-xs text-muted-foreground">
                    {rack.linhas} linhas × {rack.colunas} colunas · ordem {rack.direcao}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" onClick={() => abrirEdicao(rack)} title="Editar rack">
                    <Pencil className="size-4" /><span className="sr-only">Editar rack</span>
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => setExcluir(rack)} className="text-destructive" title="Excluir rack">
                    <Trash2 className="size-4" /><span className="sr-only">Excluir rack</span>
                  </Button>
                </div>
              </header>
              <RackDinamicoView
                rack={rack}
                destaque={
                  foco && foco.rack === rack.id
                    ? foco.pos
                    : rack.id === busca.rack
                      ? busca.pos ?? null
                      : null
                }
                descPorSku={descPorSku}
                onSalvarPosicao={(posicao) => salvarPosicao(rack, posicao)}
              />
            </section>

          )}
        </>
      )}

      <Dialog open={dialogo !== null} onOpenChange={(aberto) => !aberto && setDialogo(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{dialogo === "editar" ? "Editar rack" : "Criar rack"}</DialogTitle>
            <DialogDescription>Defina a estrutura e a ordem real do avanço automático.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nome-rack">Nome do rack</Label>
              <Input id="nome-rack" value={formulario.nome} onChange={(e) => setFormulario({ ...formulario, nome: e.target.value })} placeholder="Ex.: Rack 01" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="linhas-rack">Linhas</Label>
                <Input id="linhas-rack" type="number" min={1} max={100} value={formulario.linhas} onChange={(e) => setFormulario({ ...formulario, linhas: Number(e.target.value) })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="colunas-rack">Colunas</Label>
                <Input id="colunas-rack" type="number" min={1} max={52} value={formulario.colunas} onChange={(e) => setFormulario({ ...formulario, colunas: Number(e.target.value) })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Ordem de endereçamento</Label>
              <Select value={formulario.direcao} onValueChange={(direcao: "horizontal" | "vertical") => setFormulario({ ...formulario, direcao })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="horizontal">Horizontal — completar a linha</SelectItem>
                  <SelectItem value="vertical">Vertical — completar a coluna</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={() => void aplicarFormulario()} className="w-full"><Save className="size-4" /> Salvar rack</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={excluir !== null} onOpenChange={(aberto) => !aberto && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {excluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação remove somente este guia local. Nenhum dado oficial será alterado.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (!excluir) return;
              const proximos = racks.filter((item) => item.id !== excluir.id);
              void excluirRackDinamicoCloud(excluir.id, racks).catch(() => toast.error("Não foi possível excluir no banco central"));
              setSelecionado(proximos[0]?.id ?? null);
              setExcluir(null);
              toast.success("Rack dinâmico excluído");
            }}>Excluir rack</AlertDialogAction>

          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmarReducao !== null} onOpenChange={(aberto) => !aberto && setConfirmarReducao(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>A redução removerá posições preenchidas</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmarReducao?.removidas} posição(ões) com produto ficarão fora da nova estrutura. Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const alterado = confirmarReducao?.rack;
              if (!alterado) return;
              void salvarRack(alterado);
              setConfirmarReducao(null);
              toast.success("Rack atualizado");
            }}>Aplicar redução</AlertDialogAction>

          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

function RackDinamicoView({ rack, destaque, descPorSku, onSalvarPosicao }: {
  rack: RackDinamico;
  destaque: string | null;
  descPorSku: Map<string, string>;
  onSalvarPosicao: (posicao: PosicaoDinamica) => Promise<boolean>;
}) {
  const ordem = useMemo(() => sequenciaPosicoes(rack), [rack]);
  const [atual, setAtual] = useState<string | null>(null);
  const [anterior, setAnterior] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const posicaoAtual = rack.posicoes.find((p) => p.id === atual) ?? null;

  useEffect(() => {
    setAtual(destaque && rack.posicoes.some((posicao) => posicao.id === destaque) ? destaque : null);
    setAnterior(null);
    setValor("");
  }, [rack.id, destaque]);

  useEffect(() => {
    if (!destaque) return;
    const timerDestaque = window.setTimeout(() => {
      document.getElementById(`din-pos-${rack.id}-${destaque}`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }, 120);
    return () => window.clearTimeout(timerDestaque);
  }, [rack.id, destaque]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const focarCampo = () => {
    requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    });
  };

  useEffect(() => {
    if (atual) focarCampo();
  }, [atual]);

  const selecionar = (id: string | null) => {
    if (timer.current) clearTimeout(timer.current);
    setValor("");
    setAtual(id);
    if (id) liberarAudio();
  };

  const avancar = (id: string) => {
    const indice = ordem.indexOf(id);
    const proxima = ordem[indice + 1] ?? null;
    setAnterior(id);
    setValor("");
    setAtual(proxima);
    if (!proxima) toast.success("Você chegou à última posição do rack.");
  };

  const gravar = async (bruto: string) => {
    if (timer.current) clearTimeout(timer.current);
    const sku = extrairSku(bruto);
    if (!sku || !descPorSku.has(sku)) {
      somErro();
      setValor("");
      toast.error("Código não encontrado na Base Geral");
      focarCampo();
      return;
    }
    if (!atual) return;
    const base = rack.posicoes.find((posicao) => posicao.id === atual);
    if (!base) return;
    const salvo = await onSalvarPosicao({
      ...base,
      sku,
      descricao: descPorSku.get(sku) ?? "",
      status: base.status === "cheia" ? "cheia" : "ocupada",
      atualizadoEm: new Date().toISOString(),
    });
    if (!salvo) {
      somErro();
      focarCampo();
      return;
    }
    somSucesso();
    toast.success(`SKU ${sku} salvo em ${atual}`, { duration: 1200 });
    avancar(atual);
  };

  const digitar = (entrada: string) => {
    const limpo = entrada.replace(/\\D/g, "").slice(0, 30);
    setValor(limpo);
    if (timer.current) clearTimeout(timer.current);
    if (limpo.length >= 5) timer.current = setTimeout(() => void gravar(limpo), 300);
  };

  const alterarStatus = async (id: string) => {
    const base = rack.posicoes.find((p) => p.id === id);
    if (!base) return;
    const cheia = base.status === "cheia";
    const ok = await onSalvarPosicao({
      ...base,
      status: cheia ? (base.sku ? "ocupada" : "livre") : "cheia",
      atualizadoEm: new Date().toISOString(),
    });
    if (ok) toast.success(cheia ? `Posição ${id} liberada do bloqueio` : `Posição ${id} marcada como cheia`);
  };

  const limpar = async (id: string) => {
    const base = rack.posicoes.find((p) => p.id === id);
    if (!base) return;
    const ok = await onSalvarPosicao({
      ...base,
      sku: null,
      descricao: "",
      status: base.status === "cheia" ? "cheia" : "livre",
      atualizadoEm: new Date().toISOString(),
    });
    if (ok) toast.success(`Posição ${id} liberada`);
  };

  return (
    <div className="p-3">
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-1 pb-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">{atual ? `Linha ${rack.posicoes.find((p) => p.id === atual)?.linha} — Coluna ${rotuloColuna(rack.posicoes.find((p) => p.id === atual)?.coluna ?? 0)}` : "Selecione uma posição"}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
          {rack.direcao === "horizontal" ? <ArrowRight className="size-4" /> : <ArrowDown className="size-4" />}
          {rack.direcao === "horizontal" ? "Horizontal" : "Vertical"}
        </span>
      </div>

      <div className="mt-3 max-h-[72vh] overflow-auto overscroll-contain px-1 pb-3 [scrollbar-gutter:stable]">
        <div
          className="grid w-max items-end gap-x-2 gap-y-3 sm:gap-x-3 sm:gap-y-4"
          style={{ gridTemplateColumns: `3rem repeat(${rack.colunas}, minmax(6.5rem, 8.5rem))` }}
        >
          <span className="sticky top-0 left-0 z-20 h-7 bg-background" />
          {Array.from({ length: rack.colunas }, (_, coluna) => (
            <span key={coluna} className="sticky top-0 z-10 grid h-7 place-items-center bg-background text-xs font-bold text-muted-foreground">
              {rotuloColuna(coluna)}
            </span>
          ))}
          {Array.from({ length: rack.linhas }, (_, indiceLinha) => {
            const linha = indiceLinha + 1;
            return (
              <RackDinamicoLinha
                key={linha}
                linha={linha}
                rack={rack}
                atual={atual}
                anterior={anterior}
                destaque={destaque}
                onSelecionar={selecionar}
              />
            );
          })}
        </div>
      </div>

      <Dialog open={Boolean(posicaoAtual)} onOpenChange={(aberto) => !aberto && selecionar(null)}>
        {posicaoAtual && (
          <DialogContent
            className="max-h-[min(92dvh,48rem)] w-[calc(100vw_-_2rem)] max-w-xl overflow-x-hidden overflow-y-auto rounded-2xl p-4 sm:p-6"
            onOpenAutoFocus={(evento) => evento.preventDefault()}
          >
            <DialogHeader>
              <DialogDescription>Rack {rack.nome} · Linha {posicaoAtual.linha} · Coluna {rotuloColuna(posicaoAtual.coluna)}</DialogDescription>
              <DialogTitle className="text-2xl">Posição {posicaoAtual.id}</DialogTitle>
            </DialogHeader>

            <div className="space-y-3">
              <div className="rounded-md border border-border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Situação atual</p>
                {posicaoAtual.sku ? (
                  <>
                    <p className="mt-1 font-mono text-xl font-bold">{posicaoAtual.sku}</p>
                    <p className="text-sm text-muted-foreground">{posicaoAtual.descricao || "Sem descrição"}</p>
                  </>
                ) : <p className="mt-1 text-sm text-muted-foreground">Nenhum produto nesta posição.</p>}
              </div>

              {posicaoAtual.status !== "cheia" && (
                <div className="rounded-md border-2 border-primary bg-background p-3">
                  <Label htmlFor={`bipagem-${rack.id}-${posicaoAtual.id}`} className="text-xs font-semibold uppercase">Bipar ou digitar SKU</Label>
                  <Input
                    ref={input}
                    id={`bipagem-${rack.id}-${posicaoAtual.id}`}
                    value={valor}
                    onFocus={liberarAudio}
                    onChange={(e) => digitar(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void gravar(valor); } }}
                    inputMode="numeric"
                    placeholder="Bipe o código do produto"
                    className="mt-1 h-12 text-center text-lg font-bold"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void alterarStatus(posicaoAtual.id)}>
                  {posicaoAtual.status === "cheia" ? "Liberar posição" : "Marcar como cheia"}
                </Button>
                {posicaoAtual.sku && (
                  <Button variant="outline" className="text-destructive" onClick={() => void limpar(posicaoAtual.id)}>
                    <X className="size-4" /> Limpar posição
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                <Button variant="outline" disabled={ordem.indexOf(posicaoAtual.id) <= 0} onClick={() => selecionar(ordem[ordem.indexOf(posicaoAtual.id) - 1] ?? null)}>
                  Posição anterior
                </Button>
                <Button variant="outline" disabled={ordem.indexOf(posicaoAtual.id) >= ordem.length - 1} onClick={() => selecionar(ordem[ordem.indexOf(posicaoAtual.id) + 1] ?? null)}>
                  Próxima posição
                </Button>
              </div>
              <Button variant="secondary" className="w-full" onClick={() => selecionar(null)}>Fechar</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function RackDinamicoLinha({ linha, rack, atual, anterior, destaque, onSelecionar }: {
  linha: number;
  rack: RackDinamico;
  atual: string | null;
  anterior: string | null;
  destaque: string | null;
  onSelecionar: (id: string) => void;
}) {
  return (
    <>
      <span className="sticky left-0 z-10 grid h-28 place-content-center bg-transparent px-1 text-center leading-none">
        <span className="block text-[9px] font-semibold tracking-wide text-muted-foreground uppercase">Linha</span>
        <span className="mt-1 block text-lg font-extrabold tabular-nums text-foreground">{String(linha).padStart(2, "0")}</span>
      </span>
      {Array.from({ length: rack.colunas }, (_, coluna) => {
        const posicao = rack.posicoes.find((item) => item.linha === linha && item.coluna === coluna);
        if (!posicao) return <div key={coluna} className="h-28 bg-transparent" />;
        const estado = statusPosicao(posicao);
        return (
          <Button
            key={posicao.id}
            type="button"
            variant="ghost"
            onClick={() => onSelecionar(posicao.id)}
            className={cn(
              "rack-box group relative h-28 w-full min-w-0 items-stretch justify-start overflow-hidden rounded-sm border-0 p-2.5 text-left whitespace-normal shadow-none transition-[background,box-shadow,transform,filter] duration-200",
              estado === "ocupada"
                ? "rack-box-occupied hover:brightness-[1.04]"
                : estado === "cheia"
                  ? "rack-box-blocked hover:brightness-105"
                  : "rack-box-empty hover:bg-slate-200/60",
              (atual === posicao.id || destaque === posicao.id) && "z-[1] ring-[3px] ring-sky-500 shadow-[0_8px_22px_rgba(14,116,210,0.28)] -translate-y-1",
              anterior === posicao.id && atual !== posicao.id && "ring-2 ring-warning",
            )}
          >
            <span className="relative z-[1] flex h-full min-w-0 flex-col">
              <span className="flex items-center justify-between gap-1 text-[10px] font-bold text-slate-500">
                <span>Posição {posicao.id}</span>
              </span>
              {posicao.sku ? (
                <>
                  <span className="mt-1 flex items-center gap-1 text-base leading-tight font-extrabold tracking-tight text-slate-800 sm:text-lg">
                    <span className="truncate">{posicao.sku}</span>
                  </span>
                  <span className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-600 sm:text-[11px]">
                    {posicao.descricao || "Produto"}
                  </span>
                </>
              ) : estado === "cheia" ? (
                <span className="mt-auto flex items-center gap-1 pt-2 text-[10px] font-bold tracking-wide text-amber-600 uppercase">
                  Posição cheia
                </span>
              ) : (
                <span className="mt-auto flex items-center gap-1 pt-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Livre
                </span>
              )}
            </span>
          </Button>
        );
      })}
    </>
  );
}) {
  return (
    <>
      <span className="sticky left-0 z-10 grid h-28 place-content-center bg-transparent px-1 text-center leading-none">
        <span className="text-[10px] font-semibold text-muted-foreground uppercase">Linha</span>
        <span className="text-xl font-bold">{String(linha).padStart(2, "0")}</span>
      </span>
      {Array.from({ length: rack.colunas }, (_, coluna) => {
        const posicao = rack.posicoes.find((item) => item.linha === linha && item.coluna === coluna);
        if (!posicao) return <span key={coluna} />;
        const estado = statusPosicao(posicao);
        return (
          <div id={`din-pos-${rack.id}-${posicao.id}`} key={posicao.id} className={cn(
            "relative h-28 w-full min-w-0 overflow-hidden rounded-sm border border-slate-200 bg-white p-2.5 text-left text-slate-800 shadow-sm transition-[box-shadow,transform,border-color] duration-200 hover:border-primary/60",
            estado === "cheia" && "border-amber-400/70",
            estado === "ocupada" && "border-success/40",
            atual === posicao.id && "border-primary ring-2 ring-primary/40",
            anterior === posicao.id && atual !== posicao.id && "border-warning ring-1 ring-warning/50",
            destaque === posicao.id && "animate-pulse ring-4 ring-primary/60",
          )}>
            <Button variant="ghost" onClick={() => onSelecionar(posicao.id)} className="h-full min-h-20 w-full items-stretch justify-start overflow-hidden p-0 pb-7 text-left text-slate-800 whitespace-normal hover:bg-transparent">
              <span className="block w-full">
                <span className="block text-xs font-semibold text-muted-foreground">Posição {posicao.id}</span>
                {posicao.sku ? (
                  <>
                    <span className="mt-1 block truncate text-base font-extrabold leading-tight tracking-tight text-slate-800 sm:text-lg">{posicao.sku}</span>
                    <span className="mt-1 block line-clamp-2 text-[10px] font-normal leading-snug text-slate-600 sm:text-[11px]">{posicao.descricao}</span>
                  </>
                ) : null}
                <span className={cn(
                  "mt-1 block text-[10px] font-semibold uppercase",
                  estado === "cheia" ? "text-amber-700" : estado === "ocupada" ? "text-emerald-700" : "text-slate-500",
                )}>
                  {estado === "cheia" ? "Cheia — sem espaço" : estado === "ocupada" ? "Ocupada" : "Livre"}
                </span>
              </span>
            </Button>
            <div className="absolute right-1 bottom-1 flex items-center gap-0.5">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void onAlternarCheia(posicao.id)}
                className={cn("h-7 px-1.5 text-[10px] font-bold uppercase", estado === "cheia" ? "text-destructive" : "text-muted-foreground")}
                title={estado === "cheia" ? `Desmarcar cheia em ${posicao.id}` : `Marcar ${posicao.id} como cheia`}
              >
                {estado === "cheia" ? "Liberar" : "Cheia"}
              </Button>
              {posicao.sku && (
                <Button size="icon" variant="ghost" onClick={() => void onLimpar(posicao.id)} className="size-7 text-destructive" title={`Limpar ${posicao.id}`}>
                  <X className="size-3.5" /><span className="sr-only">Limpar posição</span>
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}
