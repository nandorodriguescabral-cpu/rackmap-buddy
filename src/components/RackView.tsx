import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  Undo2,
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
  acoesTopo?: ReactNode;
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
  acoesTopo,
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
  const desfazer = useApp((s) => s.desfazer);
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
    <section className="rack-visual-shell relative overflow-hidden bg-transparent">
      <header className="flex items-center justify-between gap-3 px-1 pb-3 pt-1 sm:px-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.16em] text-primary uppercase">{rotuloRua(rack.estacao)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="text-xl leading-none font-extrabold tracking-tight text-foreground uppercase sm:text-2xl">
              RACK {String(rack.rack).padStart(2, "0")}
            </h2>
            {acoesTopo && <div className="shrink-0 [&_button]:h-8 [&_button]:text-xs">{acoesTopo}</div>}
          </div>
          <p className="mt-1 font-mono text-[10px] font-medium text-muted-foreground sm:text-[11px]">
            {enderecoCurtoPartes({ rua: rack.estacao, rack: rack.rack, linha: null, coluna: null })} ·{" "}
            {capacidade.ocupadas}/{capacidade.total} ocupadas · {capacidade.livres} livres
            {capacidade.cheias > 0 ? ` · ${capacidade.cheias} cheias` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Desfazer última alteração"
            title="Desfazer última alteração"
            disabled={!alteracoes.length}
            onClick={desfazer}
            className="h-8 gap-1.5 px-2 text-muted-foreground"
          >
            <Undo2 className="size-4" />
            <span className="font-mono text-xs tabular-nums">{alteracoes.length}</span>
          </Button>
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
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 pb-3 text-[10px] font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-[#DCA66D]" /> Ocupada · caixa</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm border border-dashed border-slate-400 bg-transparent" /> Livre · estrutura vazia</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-amber-400" /> Bloqueada / cheia</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-sky-500" /> Selecionada</span>
      </div>

      <div className="rack-visual-stage max-h-[68vh] overflow-auto overscroll-contain px-2 pb-5 pt-3 [scrollbar-gutter:stable] sm:max-h-[74vh] sm:px-4 lg:max-h-[80vh]">
        <div
          className="rack-visual-grid relative grid w-max min-w-full items-end gap-x-2 gap-y-3 sm:gap-x-3 sm:gap-y-4"
          style={{ gridTemplateColumns: `3rem repeat(${rack.colunas.length}, minmax(6.5rem, 8.5rem))` }}
        >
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
            <div className="vd-position-header">
              <DialogHeader className="pr-8 text-left">
                <DialogDescription className="vd-position-eyebrow">
                  {rotuloRua(rack.estacao)} · Rack {String(rack.rack).padStart(2, "0")}
                </DialogDescription>
                <DialogTitle className="vd-position-title">
                  Posição {posicaoSelecionada.label}
                </DialogTitle>
              </DialogHeader>
              <div className="vd-position-location">
                <span>Rack {String(rack.rack).padStart(2, "0")}</span>
                <span>Linha {posicaoSelecionada.linha}</span>
                <span>Coluna {posicaoSelecionada.coluna}</span>
              </div>
            </div>
            <div className="vd-position-summary">
              <div className="vd-position-metric">
                <strong>{skusDaPosicao(posicaoSelecionada.codigo).length}</strong>
                <span>SKUs cadastrados</span>
              </div>
              <div className="vd-position-metric">
                <strong>{skusDaPosicao(posicaoSelecionada.codigo).length}/6</strong>
                <span>Capacidade utilizada</span>
              </div>
              <div className="vd-position-status">
                <span className={statusFisico(posicaoSelecionada) === "cheia" ? "is-blocked" : skusDaPosicao(posicaoSelecionada.codigo).length ? "is-occupied" : "is-free"}>
                  {statusFisico(posicaoSelecionada) === "cheia" ? "Bloqueada" : skusDaPosicao(posicaoSelecionada.codigo).length ? "Ocupada" : "Livre"}
                </span>
              </div>
            </div>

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
      <span className="sticky left-0 z-10 grid h-28 place-content-center bg-transparent px-1 text-center leading-none">
        <span className="block text-[9px] font-semibold tracking-wide text-muted-foreground uppercase">Linha</span>
        <span className="mt-1 block text-lg font-extrabold tabular-nums text-foreground">{String(linha).padStart(2, "0")}</span>
      </span>
      {rack.colunas.map((coluna) => {
        const posicao = rack.posicoes.find((item) => item.linha === linha && item.coluna === coluna);
        if (!posicao) return <div key={coluna} className="h-28 bg-transparent" />;
        const skus = skusDaPosicao(posicao.codigo);
        return (
          <div className="rack-map-position-cell" key={coluna}>
            <CelulaMapa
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
            <span className="rack3-column-sign" aria-hidden="true">
              <span>{coluna}</span>
            </span>
          </div>
        );
      })}
      <div className="rack-shelf-beam" aria-hidden="true" style={{ gridColumn: "2 / -1" }} />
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
      variant="ghost"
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
        "rack-box group relative h-28 w-full min-w-0 items-stretch justify-start overflow-hidden rounded-sm border-0 p-2.5 text-left whitespace-normal shadow-none transition-[background,box-shadow,transform,filter] duration-200",
        posicao.codigo
          ? "rack-box-occupied hover:brightness-[1.04]"
          : bloqueada
            ? "rack-box-blocked hover:brightness-105"
            : "rack-box-empty hover:bg-slate-200/60",
        alterada && "ring-2 ring-sky-500/80",
        (destacada || selecionada) && "z-[1] ring-[3px] ring-sky-500 shadow-[0_8px_22px_rgba(14,116,210,0.28)] -translate-y-1",
        temLayout && "after:absolute after:right-1 after:top-1 after:size-2 after:rounded-full after:bg-amber-500",
      )}
    >
      <span className="relative z-[1] flex h-full min-w-0 flex-col">
        <span className="flex items-center justify-between gap-1 text-[10px] font-bold text-amber-950/75">
          <span>Posição {posicao.label}</span>
          {alterada && <Check className="size-3 text-primary" />}
        </span>
        {skus.length > 0 ? (
          <>
            <span className="mt-1 flex items-center gap-1 text-base leading-tight font-extrabold tracking-tight text-amber-950 sm:text-lg">
              <span className="truncate">{skus[0]}</span>
              {skus.length > 1 && (
                <span className="shrink-0 rounded bg-amber-950/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-950">
                  +{skus.length - 1}
                </span>
              )}
            </span>
            <span className="mt-1 line-clamp-2 text-[10px] leading-snug text-amber-950/75 sm:text-[11px]">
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
