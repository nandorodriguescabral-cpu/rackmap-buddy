import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { OpcoesBipagem, Rack, ResultadoBipagem } from "@/lib/store";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { somAtencao, somErro, somSucesso } from "@/lib/sons";
import { skusDaPosicao, rotuloCodigos } from "@/lib/sku";
import { enderecoCurtoPartes, rotuloRua } from "@/lib/endereco";
import { registrarAuditoria } from "@/lib/auditoria";
import { capacidadePosicoes, statusFisico, type StatusFisico } from "@/lib/status-posicao";
import type { Position } from "@/lib/types";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  rack: Rack;
  edicao: boolean;
  posSelecionada: string | null;
  destaque?: string | null | undefined;
  onSelecionar: (id: string | null) => void;
  onAvancar: (id: string) => void;
  onLayoutInterno?: (id: string) => void;
  comLayout?: Set<string>;
};

export function RackView({
  rack,
  edicao,
  posSelecionada,
  destaque,
  onSelecionar,
  onAvancar,
  onLayoutInterno,
  comLayout,
}: Props) {
  const definirCodigo = useApp((s) => s.definirCodigo);
  const limparPosicao = useApp((s) => s.limparPosicao);
  const limparRack = useApp((s) => s.limparRack);
  const alteracoes = useApp((s) => s.alteracoes);
  const produtos = useApp((s) => s.produtos);
  const materiais = useApp((s) => s.materiais);
  const posicoesAtuais = useApp((s) => s.posicoes);

  const descPorSku = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const produto of produtos) if (produto.descricao) mapa.set(produto.codigo, produto.descricao);
    for (const material of materiais) mapa.set(material.sku, material.descricao);
    return mapa;
  }, [produtos, materiais]);

  const alteradas = new Set(alteracoes.flatMap((a) => [a.de, a.para].filter(Boolean) as string[]));
  const capacidade = useMemo(() => capacidadePosicoes(rack.posicoes), [rack.posicoes]);
  const posicaoSelecionada = posSelecionada
    ? posicoesAtuais.find((posicao) => posicao.id === posSelecionada) ?? null
    : null;
  const selecionadaNesteRack = posicaoSelecionada?.rack === rack.rack && posicaoSelecionada.estacao === rack.estacao;

  const navegar = (sentido: "anterior" | "proxima" | "linha-anterior" | "linha-proxima") => {
    if (!posicaoSelecionada || !selecionadaNesteRack) return;
    const linhaIndice = rack.linhas.indexOf(posicaoSelecionada.linha);
    const colunaIndice = rack.colunas.indexOf(posicaoSelecionada.coluna);
    let destino: Position | undefined;

    if (sentido === "anterior" || sentido === "proxima") {
      const ordem = rack.linhas.flatMap((linha) =>
        rack.colunas.flatMap((coluna) =>
          rack.posicoes.filter((posicao) => posicao.linha === linha && posicao.coluna === coluna),
        ),
      );
      const indice = ordem.findIndex((posicao) => posicao.id === posicaoSelecionada.id);
      destino = ordem[indice + (sentido === "proxima" ? 1 : -1)];
    } else {
      const novaLinha = rack.linhas[linhaIndice + (sentido === "linha-proxima" ? 1 : -1)];
      // "Próxima linha" sempre vai para a coluna A (início) da linha seguinte.
      const colunaAlvo = sentido === "linha-proxima" ? rack.colunas[0] : rack.colunas[colunaIndice];
      if (novaLinha !== undefined && colunaAlvo !== undefined && (colunaIndice >= 0 || sentido === "linha-proxima")) {
        destino = rack.posicoes.find(
          (posicao) => posicao.linha === novaLinha && posicao.coluna === colunaAlvo,
        );
      }
    }
    if (destino) onSelecionar(destino.id);
  };

  const temDestino = (sentido: "anterior" | "proxima" | "linha-anterior" | "linha-proxima") => {
    if (!posicaoSelecionada || !selecionadaNesteRack) return false;
    const linhaIndice = rack.linhas.indexOf(posicaoSelecionada.linha);
    const colunaIndice = rack.colunas.indexOf(posicaoSelecionada.coluna);
    if (sentido === "linha-anterior") return linhaIndice > 0;
    if (sentido === "linha-proxima") return linhaIndice >= 0 && linhaIndice < rack.linhas.length - 1;
    const ordem = rack.linhas.flatMap((linha) =>
      rack.colunas.flatMap((coluna) =>
        rack.posicoes.filter((posicao) => posicao.linha === linha && posicao.coluna === coluna),
      ),
    );
    const indice = ordem.findIndex((posicao) => posicao.id === posicaoSelecionada.id);
    return sentido === "anterior" ? indice > 0 : indice >= 0 && indice < ordem.length - 1;
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_2px_10px_rgba(15,35,65,0.045)]">
      <header className="flex items-center justify-between gap-3 border-b border-border/80 bg-gradient-to-r from-card to-muted/35 px-3 py-3 sm:px-4">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.16em] text-primary uppercase">{rotuloRua(rack.estacao)}</p>
          <h2 className="mt-0.5 text-xl leading-none font-extrabold tracking-tight text-foreground uppercase sm:text-2xl">
            RACK {String(rack.rack).padStart(2, "0")}
          </h2>
          <p className="mt-1 font-mono text-[10px] font-medium text-muted-foreground sm:text-[11px]">
            {enderecoCurtoPartes({ rua: rack.estacao, rack: rack.rack, linha: null, coluna: null })} ·{" "}
            {capacidade.ocupadas}/{capacidade.total} ocupadas · {capacidade.livres} livres
            {capacidade.cheias > 0 ? ` · ${capacidade.cheias} cheias` : ""}
          </p>
        </div>
        {edicao && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-destructive">
                <Trash2 className="size-4" /> Limpar rack
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Limpar todos os endereçamentos deste rack?</AlertDialogTitle>
                <AlertDialogDescription>
                  Os produtos continuam na base, apenas os endereços do rack {rack.rack} serão removidos.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    limparRack(rack.rack, rack.estacao);
                    toast.success(`Rack ${rack.rack} limpo`);
                  }}
                >
                  Limpar rack
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 bg-muted/20 px-3 py-2 text-[10px] font-semibold text-muted-foreground sm:px-4">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" /> Endereçada</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full border border-dashed border-muted-foreground/60 bg-muted" /> Livre</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" /> Bloqueada / cheia</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" /> Selecionada</span>
      </div>

      <div className="max-h-[64vh] overflow-auto overscroll-contain p-2.5 [scrollbar-gutter:stable] sm:max-h-[72vh] sm:p-3 lg:max-h-[78vh]">
        <div
          className="grid w-max min-w-full gap-1.5 sm:gap-2"
          style={{ gridTemplateColumns: `3rem repeat(${rack.colunas.length}, minmax(6.5rem, 8.5rem))` }}
        >
          <span className="sticky top-0 left-0 z-20 h-9 rounded-lg bg-card" />
          {rack.colunas.map((coluna) => (
            <span
              key={coluna}
              className="sticky top-0 z-10 grid h-9 place-content-center rounded-lg border border-border/70 bg-muted text-xs font-bold uppercase tracking-wide text-muted-foreground shadow-sm sm:text-sm"
            >
              {coluna}
            </span>
          ))}
          {rack.linhas.map((linha) => (
            <FragmentRow
              key={linha}
              linha={linha}
              rack={rack}
              posSelecionada={posSelecionada}
              destaque={destaque}
              alteradas={alteradas}
              descPorSku={descPorSku}
              onSelecionar={onSelecionar}
              {...(onLayoutInterno ? { onLayoutInterno } : {})}
              {...(comLayout ? { comLayout } : {})}
            />
          ))}
        </div>
      </div>

      <Dialog open={Boolean(selecionadaNesteRack)} onOpenChange={(aberta) => !aberta && onSelecionar(null)}>
        {posicaoSelecionada && selecionadaNesteRack && (
          <DialogContent
            className="rack-position-dialog fixed left-1/2 top-1/2 z-50 max-h-[min(92dvh,48rem)] w-[calc(100vw_-_2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-x-hidden overflow-y-auto rounded-2xl p-4 shadow-2xl sm:p-6 [&+*]:backdrop-blur-sm"
            onOpenAutoFocus={(evento) => evento.preventDefault()}
          >
            <DialogHeader className="pr-8 text-left">
              <DialogDescription className="font-semibold uppercase">
                {rotuloRua(rack.estacao)} · Rack {String(rack.rack).padStart(2, "0")}
              </DialogDescription>
              <DialogTitle className="text-2xl">
                Posição {posicaoSelecionada.label}
              </DialogTitle>
            </DialogHeader>

            <EditorPosicao
              key={posicaoSelecionada.id}
              posicao={posicaoSelecionada}
              edicao={edicao}
              descPorSku={descPorSku}
              definirCodigo={definirCodigo}
              limparPosicao={limparPosicao}
              onAvancar={() => onAvancar(posicaoSelecionada.id)}
            />

            <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-4">
              <Button
                variant="outline"
                disabled={!temDestino("anterior")}
                onClick={() => navegar("anterior")}
              >
                <ArrowLeft className="size-4" /> Anterior
              </Button>
              <Button
                variant="outline"
                disabled={!temDestino("proxima")}
                onClick={() => navegar("proxima")}
              >
                Próxima <ArrowRight className="size-4" />
              </Button>
              <Button
                variant="outline"
                disabled={!temDestino("linha-anterior")}
                onClick={() => navegar("linha-anterior")}
              >
                <ArrowUp className="size-4" /> Linha anterior
              </Button>
              <Button
                variant="outline"
                disabled={!temDestino("linha-proxima")}
                onClick={() => navegar("linha-proxima")}
              >
                <ArrowDown className="size-4" /> Próxima linha
              </Button>
            </div>
            <Button variant="secondary" className="w-full" onClick={() => onSelecionar(null)}>
              Fechar
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function FragmentRow({
  linha,
  rack,
  posSelecionada,
  destaque,
  alteradas,
  descPorSku,
  onSelecionar,
  onLayoutInterno,
  comLayout,
}: {
  linha: string;
  rack: Rack;
  posSelecionada: string | null;
  destaque?: string | null | undefined;
  alteradas: Set<string>;
  descPorSku: Map<string, string>;
  onSelecionar: (id: string | null) => void;
  onLayoutInterno?: (id: string) => void;
  comLayout?: Set<string>;
}) {
  return (
    <>
      <span className="sticky left-0 z-10 grid h-24 place-content-center rounded-lg border border-border/70 bg-muted px-1 text-center leading-none shadow-sm">
        <span className="block text-[9px] font-semibold tracking-wide text-muted-foreground uppercase">Linha</span>
        <span className="mt-1 block text-lg font-extrabold tabular-nums text-foreground">{String(linha).padStart(2, "0")}</span>
      </span>
      {rack.colunas.map((coluna) => {
        const posicao = rack.posicoes.find((item) => item.linha === linha && item.coluna === coluna);
        if (!posicao) return <div key={coluna} className="h-24 rounded-lg border border-dashed border-border/50 bg-muted/20" />;
        const skus = skusDaPosicao(posicao.codigo);
        return (
          <CelulaMapa
            key={coluna}
            posicao={posicao}
            skus={skus}
            descricao={skus[0] ? descPorSku.get(skus[0]) ?? "" : ""}
            selecionada={posSelecionada === posicao.id}
            destacada={destaque === posicao.id}
            alterada={alteradas.has(posicao.id)}
            temLayout={comLayout?.has(posicao.id) ?? false}
            onSelecionar={onSelecionar}
            {...(onLayoutInterno ? { onLayoutInterno } : {})}
          />
        );
      })}
    </>
  );
}

function CelulaMapa({
  posicao,
  skus,
  descricao,
  selecionada,
  destacada,
  alterada,
  temLayout,
  onSelecionar,
  onLayoutInterno,
}: {
  posicao: Position;
  skus: string[];
  descricao: string;
  selecionada: boolean;
  destacada: boolean;
  alterada: boolean;
  temLayout: boolean;
  onSelecionar: (id: string | null) => void;
  onLayoutInterno?: (id: string) => void;
}) {
  const longo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abriuLongo = useRef(false);
  const bloqueada = statusFisico(posicao) === "cheia";

  const iniciarLongo = () => {
    if (!onLayoutInterno) return;
    abriuLongo.current = false;
    longo.current = setTimeout(() => {
      abriuLongo.current = true;
      onLayoutInterno(posicao.id);
    }, 550);
  };
  const cancelarLongo = () => {
    if (longo.current) clearTimeout(longo.current);
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        if (abriuLongo.current) {
          abriuLongo.current = false;
          return;
        }
        onSelecionar(posicao.id);
      }}
      onPointerDown={iniciarLongo}
      onPointerUp={cancelarLongo}
      onPointerLeave={cancelarLongo}
      onContextMenu={(evento) => {
        if (!onLayoutInterno) return;
        evento.preventDefault();
        onLayoutInterno(posicao.id);
      }}
      className={cn(
        "group relative h-24 w-full min-w-0 items-stretch justify-start overflow-hidden rounded-xl border p-2 text-left whitespace-normal shadow-[0_1px_2px_rgba(15,35,65,0.035)] transition-[background,border-color,box-shadow,transform] duration-150",
        posicao.codigo
          ? "border-emerald-600/25 bg-emerald-500/[0.055] hover:border-emerald-600/40 hover:bg-emerald-500/[0.09]"
          : bloqueada
            ? "border-amber-500/40 bg-amber-500/[0.07] hover:bg-amber-500/[0.11]"
            : "border-dashed border-border bg-muted/25 hover:border-primary/40 hover:bg-primary/[0.035]",
        alterada && "border-primary/70 ring-1 ring-primary/40",
        (destacada || selecionada) && "z-[1] border-primary bg-primary/[0.08] ring-2 ring-primary/35 shadow-md",
        temLayout && "ring-1 ring-warning/60",
      )}
    >
      <span className="flex h-full min-w-0 flex-col">
        <span className="flex items-center justify-between gap-1 text-[10px] font-semibold text-muted-foreground">
          <span>Posição {posicao.label}</span>
          {alterada && <Check className="size-3 text-primary" />}
        </span>
        {skus.length > 0 ? (
          <>
            <span className="mt-1 flex items-center gap-1 text-base leading-tight font-extrabold tracking-tight text-foreground sm:text-lg">
              <span className="truncate">{skus[0]}</span>
              {skus.length > 1 && (
                <span className="shrink-0 rounded-md border border-border/70 bg-card px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">
                  +{skus.length - 1}
                </span>
              )}
            </span>
            <span className="mt-1 line-clamp-2 text-[10px] leading-snug text-muted-foreground sm:text-[11px]">
              {descricao || "Produto"}
            </span>
          </>
        ) : bloqueada ? (
          <span className="mt-auto flex items-center gap-1 pt-2 text-[10px] font-bold tracking-wide text-amber-600 uppercase dark:text-amber-400">
            <Ban className="size-3.5" /> Cheia
          </span>
        ) : (
          <span className="mt-auto flex items-center gap-1 pt-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
            <AlertTriangle className="size-3.5" /> Livre
          </span>
        )}
        {temLayout && <span className="mt-auto pt-1 text-[9px] font-bold tracking-wide text-amber-600 uppercase dark:text-amber-400">Subendereço</span>}
      </span>
    </Button>
  );
}

function EditorPosicao({
  posicao,
  edicao,
  descPorSku,
  definirCodigo,
  limparPosicao,
  onAvancar,
}: {
  posicao: Position;
  edicao: boolean;
  descPorSku: Map<string, string>;
  definirCodigo: (id: string, codigo: string, opcoes?: OpcoesBipagem) => ResultadoBipagem;
  limparPosicao: (id: string) => void;
  onAvancar: () => void;
}) {
  // Cada posição abre com o campo vazio e focado, pronto para receber o próximo código.
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState(false);
  const [listaAberta, setListaAberta] = useState(true);
  const [corrigindo, setCorrigindo] = useState<string | null>(null);
  const [dup, setDup] = useState<{ sku: string; de: string; para: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const substituirSku = useApp((s) => s.substituirSku);
  const moverSku = useApp((s) => s.moverSku);
  const definirStatusPosicao = useApp((s) => s.definirStatusPosicao);
  const skus = skusDaPosicao(posicao.codigo);
  const bloqueada = statusFisico(posicao) === "cheia";

  /** Mantém o campo sempre em foco e com o texto selecionado: a próxima bipagem substitui o conteúdo. */
  const focarCampo = () => {
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
  };

  useEffect(() => {
    focarCampo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const gravar = (bruto: string, confirmarRealocacao = false) => {
    if (timer.current) clearTimeout(timer.current);
    if (!bruto) return;
    const resultado = definirCodigo(posicao.id, bruto, { confirmarRealocacao });
    if (resultado.duplicado) {
      somAtencao();
      focarCampo();
      registrarAuditoria({
        tipo: "enderecamento",
        acao: "DUPLICIDADE DETECTADA (Linha de Separação)",
        sku: resultado.sku ?? null,
        de: resultado.de ?? null,
        para: resultado.para ?? null,
      });
      setDup({ sku: resultado.sku ?? "", de: resultado.de ?? "", para: resultado.para ?? "" });
      return;
    }
    if (resultado.ok) {
      resultado.atencao ? somAtencao() : somSucesso();
      if (resultado.atencao) {
        toast.warning(`SKU ${resultado.sku} realocado`, { description: `De ${resultado.de} para ${resultado.para}` });
      } else {
        toast.success(`Código aceito — SKU ${resultado.sku ?? ""}`, { duration: 1200 });
      }
      // mantém o foco: ao avançar, a próxima posição abre com o campo vazio e selecionado.
      focarCampo();
      onAvancar();
      return;
    }
    somErro();
    setErro(true);
    focarCampo();
    toast.error(resultado.msg ?? "Código inválido");
  };

  const digitar = (novoValor: string) => {
    const limpo = novoValor.replace(/\D/g, "").slice(0, 30);
    setValor(limpo);
    setErro(false);
    if (timer.current) clearTimeout(timer.current);
    if (corrigindo === null && limpo.length >= 5) timer.current = setTimeout(() => gravar(limpo), 280);
  };

  const confirmarCorrecao = () => {
    if (corrigindo === null) return;
    const resultado = substituirSku(posicao.id, corrigindo, valor);
    if (resultado.ok) {
      somSucesso();
      toast.success(`Código corrigido — SKU ${resultado.sku ?? ""}`, { duration: 1200 });
      setCorrigindo(null);
      focarCampo();
      return;
    }
    somErro();
    setErro(true);
    focarCampo();
    toast.error(resultado.msg ?? "Código inválido");
  };

  return (
    <div className="rack-editor-content space-y-3">
      {edicao && (
        <div className={cn("rounded-md border-2 bg-card p-3", erro ? "border-destructive" : "border-primary")}> 
          <label htmlFor={`codigo-${posicao.id}`} className="mb-1 block text-xs font-bold text-muted-foreground uppercase">
            {corrigindo ? `Corrigir ${corrigindo}` : "Bipar ou digitar código"}
          </label>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              id={`codigo-${posicao.id}`}
              value={valor}
              onChange={(evento) => digitar(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  corrigindo ? confirmarCorrecao() : gravar(valor);
                }
                if (evento.key === "Escape" && corrigindo) {
                  setCorrigindo(null);
                  setValor("");
                }
              }}
              inputMode="numeric"
              pattern="\d*"
              maxLength={30}
              placeholder="Código do produto"
              className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-lg font-bold outline-none focus:ring-2 focus:ring-ring"
            />
            <Button onClick={() => (corrigindo ? confirmarCorrecao() : gravar(valor))} disabled={!valor} aria-label="Salvar código">
              <Check className="size-5" />
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-md border border-border">
        <Button
          variant="ghost"
          className="h-11 w-full justify-between rounded-none px-3"
          onClick={() => setListaAberta((aberta) => !aberta)}
        >
          <span>{skus.length} produto{skus.length === 1 ? "" : "s"} nesta posição</span>
          {listaAberta ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </Button>
        {listaAberta && (
          <ul className="max-h-64 divide-y divide-border overflow-y-auto border-t border-border">
            {skus.length === 0 && <li className="p-4 text-sm text-muted-foreground">Nenhum produto endereçado.</li>}
            {skus.map((sku) => (
              <li key={sku} className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-base font-bold text-foreground">{sku}</p>
                  <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                    {descPorSku.get(sku) || "Descrição não encontrada na Base Geral"}
                  </p>
                </div>
                {edicao && (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCorrigindo(sku);
                        setValor(sku);
                        requestAnimationFrame(() => {
                          inputRef.current?.focus();
                          inputRef.current?.select();
                        });
                      }}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      aria-label={`Remover SKU ${sku}`}
                      onClick={() => moverSku(sku, posicao.id, null, "remocao")}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-2 text-sm sm:flex sm:flex-wrap sm:items-center sm:justify-between">
        <span className={cn("font-semibold uppercase", bloqueada ? "text-warning" : "text-muted-foreground")}>
          {bloqueada ? "Posição cheia" : skus.length ? "Posição ocupada" : "Posição livre"}
        </span>
        {edicao && (
          <div className="grid grid-cols-1 gap-2 sm:flex">
            {!posicao.codigo && (
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => {
                  definirStatusPosicao(posicao.id, bloqueada ? "livre" : "cheia");
                  toast.success(bloqueada ? "Posição liberada" : "Posição marcada como CHEIA");
                }}
              >
                {bloqueada ? "Liberar" : "Marcar cheia"}
              </Button>
            )}
            {posicao.codigo && (
              <Button variant="outline" size="sm" className="w-full text-destructive sm:w-auto" onClick={() => limparPosicao(posicao.id)}>
                Limpar posição
              </Button>
            )}
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(dup)}
        onOpenChange={(aberta) => {
          if (!aberta) {
            setDup(null);
            focarCampo();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-warning">Produto já endereçado</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                <p>SKU <strong className="text-foreground">{dup?.sku}</strong></p>
                <p>Endereço atual: <strong className="text-foreground">{dup?.de}</strong></p>
                <p>Novo endereço: <strong className="text-foreground">{dup?.para}</strong></p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDup(null)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const sku = dup?.sku ?? "";
                setDup(null);
                if (sku) gravar(sku, true);
              }}
            >
              Confirmar novo endereço
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
