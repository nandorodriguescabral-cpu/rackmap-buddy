import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Check, AlertTriangle, Ban } from "lucide-react";
import { toast } from "sonner";
import type { OpcoesBipagem, Rack, ResultadoBipagem } from "@/lib/store";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { somAtencao, somErro, somSucesso } from "@/lib/sons";
import { skusDaPosicao, rotuloCodigos } from "@/lib/sku";
import { enderecoCurtoPartes, rotuloRua } from "@/lib/endereco";
import { registrarAuditoria } from "@/lib/auditoria";
import { capacidadePosicoes, statusFisico, type StatusFisico } from "@/lib/status-posicao";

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

type Props = {
  rack: Rack;
  edicao: boolean;
  posSelecionada: string | null;
  destaque?: string | null | undefined;
  onSelecionar: (id: string | null) => void;
  onAvancar: (id: string) => void;
  /** toque longo na posição: abre o layout interno / subendereçamento */
  onLayoutInterno?: (id: string) => void;
  /** posições que já possuem layout interno */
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
  // índice por SKU (texto): busca instantânea mesmo com dezenas de milhares de itens
  const descPorSku = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);
  const alteradas = new Set(alteracoes.flatMap((a) => [a.de, a.para].filter(Boolean) as string[]));
  // capacidade REAL do rack: cheia/bloqueada não conta como livre
  const capacidade = useMemo(() => capacidadePosicoes(rack.posicoes), [rack.posicoes]);

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0">
          {/* Hierarquia visual: RUA → RACK, sempre grande e legível */}
          <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
            {rotuloRua(rack.estacao)}
          </p>
          <h2 className="text-2xl leading-none font-black tracking-tight uppercase">
            RACK {String(rack.rack).padStart(2, "0")}
          </h2>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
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

      <div className="max-h-[68vh] overflow-auto overscroll-contain p-2 [scrollbar-gutter:stable] sm:max-h-[72vh] lg:max-h-[78vh]">
        <div
          className="grid w-max min-w-full gap-1.5"
          style={{ gridTemplateColumns: `3.5rem repeat(${rack.colunas.length}, minmax(8.5rem,1fr))` }}
        >
          <span className="sticky top-0 left-0 z-20 rounded-md bg-card" />
          {rack.colunas.map((c) => (
            <span
              key={c}
              className="sticky top-0 z-10 rounded-md bg-secondary py-2 text-center text-base leading-none font-bold text-foreground uppercase shadow-sm"
            >
              {c}
            </span>
          ))}
          {rack.linhas.map((l) => (
            <FragmentRow
              key={l}
              linha={l}
              rack={rack}
              edicao={edicao}
              posSelecionada={posSelecionada}
              destaque={destaque}
              alteradas={alteradas}
              descPorSku={descPorSku}
              onSelecionar={onSelecionar}
              onAvancar={onAvancar}
              definirCodigo={definirCodigo}
              limparPosicao={limparPosicao}
              {...(onLayoutInterno ? { onLayoutInterno } : {})}
              {...(comLayout ? { comLayout } : {})}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function FragmentRow({
  linha,
  rack,
  edicao,
  posSelecionada,
  destaque,
  alteradas,
  descPorSku,
  onSelecionar,
  onAvancar,
  definirCodigo,
  limparPosicao,
  onLayoutInterno,
  comLayout,
}: {
  linha: string;
  rack: Rack;
  edicao: boolean;
  posSelecionada: string | null;
  destaque?: string | null | undefined;
  alteradas: Set<string>;
  descPorSku: Map<string, string>;
  onSelecionar: (id: string | null) => void;
  onAvancar: (id: string) => void;
  definirCodigo: (id: string, codigo: string, opcoes?: OpcoesBipagem) => ResultadoBipagem;
  limparPosicao: (id: string) => void;
  onLayoutInterno?: (id: string) => void;
  comLayout?: Set<string>;
}) {
  return (
    <>
      <span className="sticky left-0 z-10 grid min-h-24 place-content-center rounded-md bg-secondary px-1 text-center leading-none shadow-sm">
        <span className="block text-[10px] font-semibold text-muted-foreground uppercase">
          Linha
        </span>
        <span className="block text-xl font-bold">{String(linha).padStart(2, "0")}</span>
      </span>
      {rack.colunas.map((c) => {
        const pos = rack.posicoes.find((p) => p.linha === linha && p.coluna === c);
        if (!pos) return <div key={c} className="rounded-md border border-dashed border-border/50" />;
        return (
          <Celula
            key={c}
            id={pos.id}
            label={pos.label}
            codigo={pos.codigo}
            descricao={skusDaPosicao(pos.codigo)
              .map((sku) => descPorSku.get(sku) ?? "")
              .filter(Boolean)
              .join(" • ")}
            descPorSku={descPorSku}
            naBaseGeral={skusDaPosicao(pos.codigo).every((sku) => descPorSku.has(sku))}
            status={statusFisico(pos)}
            edicao={edicao}
            selecionada={posSelecionada === pos.id}
            destacada={destaque === pos.id}
            alterada={alteradas.has(pos.id)}
            onSelecionar={onSelecionar}
            onAvancar={onAvancar}
            definirCodigo={definirCodigo}
            limparPosicao={limparPosicao}
            temLayout={comLayout?.has(pos.id) ?? false}
            {...(onLayoutInterno ? { onLayoutInterno } : {})}
          />
        );
      })}
    </>
  );
}

/**
 * Sessão de bipagem: só fica ativa quando o usuário toca no campo de SKU.
 * Enquanto ativa, o avanço automático mantém o foco (fluxo rápido de bipagem).
 * Um toque simples numa posição encerra a sessão e apenas seleciona.
 */
let bipando = false;

function Celula({
  id,
  label,
  codigo,
  descricao,
  descPorSku,
  naBaseGeral,
  status,
  edicao,
  selecionada,
  destacada,
  alterada,
  onSelecionar,
  onAvancar,
  definirCodigo,
  limparPosicao,
  onLayoutInterno,
  temLayout,
}: {
  id: string;
  label: string;
  codigo: string | null;
  descricao: string;
  descPorSku: Map<string, string>;
  naBaseGeral: boolean;
  status: StatusFisico;
  edicao: boolean;
  selecionada: boolean;
  destacada: boolean;
  alterada: boolean;
  onSelecionar: (id: string | null) => void;
  onAvancar: (id: string) => void;
  definirCodigo: (id: string, codigo: string, opcoes?: OpcoesBipagem) => ResultadoBipagem;
  limparPosicao: (id: string) => void;
  onLayoutInterno?: (id: string) => void;
  temLayout?: boolean;
}) {
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState(false);
  /** SKU em correção: campo livre (apagar/adicionar caracteres), salva só no Enter/✓. */
  const [corrigindo, setCorrigindo] = useState<string | null>(null);
  const substituirSku = useApp((s) => s.substituirSku);
  const moverSku = useApp((s) => s.moverSku);
  /** capacidade física da posição (informação separada do endereço oficial) */
  const definirStatusPosicao = useApp((s) => s.definirStatusPosicao);
  const bloqueada = status === "cheia";
  const alternarCapacidade = () => {
    definirStatusPosicao(id, bloqueada ? "livre" : "cheia");
    toast.success(bloqueada ? "Posição liberada" : "Posição marcada como CHEIA", { duration: 1200 });
  };
  // Uma posição aceita quantos SKUs forem necessários. O ";" é só o separador.
  const skus = skusDaPosicao(codigo);
  const rotulo = rotuloCodigos(codigo);
  const [listaAberta, setListaAberta] = useState(false);
  const [dup, setDup] = useState<{ sku: string; de: string; para: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const editando = edicao && selecionada;

  useEffect(() => {
    // Selecionar uma posição apenas destaca: nada de foco automático,
    // teclado do celular ou rolagem da tela. O campo só recebe foco quando
    // o usuário toca nele para bipar/digitar.
    if (editando) {
      setValor("");
      setErro(false);
      setCorrigindo(null);
      if (bipando) requestAnimationFrame(() => ref.current?.focus());
    }
  }, [editando]);

  /**
   * Bipagem: o leitor pode mandar o código completo. Esperamos um instante
   * após o último dígito (ou o Enter do leitor) e então extraímos o SKU,
   * gravamos, tocamos o som e avançamos — sem toque na tela.
   */
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Toque longo (550 ms) abre o layout interno / subendereçamento da posição. */
  const longo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abriuLongo = useRef(false);

  const gravar = (bruto: string, confirmarRealocacao = false) => {
    if (timer.current) clearTimeout(timer.current);
    if (!bruto) return;
    const r = definirCodigo(id, bruto, { confirmarRealocacao });
    if (r.duplicado) {
      // NADA foi alterado: som de atenção e confirmação obrigatória
      somAtencao();
      setValor("");
      registrarAuditoria({
        tipo: "enderecamento",
        acao: "DUPLICIDADE DETECTADA (Linha de Separação)",
        sku: r.sku ?? null,
        de: r.de ?? null,
        para: r.para ?? null,
      });
      setDup({ sku: r.sku ?? "", de: r.de ?? "", para: r.para ?? "" });
      return;
    }

    if (r.ok && r.atencao) {
      somAtencao();
      setValor("");
      toast.warning(`⚠ SKU ${r.sku} realocado`, {
        description: `De ${r.de} para ${r.para}`,
      });
      onAvancar(id);
    } else if (r.ok) {
      somSucesso();
      setValor("");
      toast.success(`✓ Código aceito — SKU ${r.sku ?? ""}`, { duration: 1200 });
      onAvancar(id);
    } else {
      somErro();
      setErro(true);
      setValor("");
      toast.error(`✕ ${r.msg ?? "Código inválido"}`);
    }
  };

  /**
   * O leitor envia o código completo em rajada. Só processamos quando a
   * sequência PARA de crescer — assim nunca capturamos um pedaço do código
   * (que poderia conter outro grupo de 5 dígitos e endereçar outro produto).
   */
  const digitar = (v: string) => {
    const limpo = v.replace(/\D/g, "").slice(0, 30);
    setValor(limpo);
    setErro(false);
    if (timer.current) clearTimeout(timer.current);
    // Em correção o texto é livre: nada é salvo sozinho (permite apagar 1 dígito).
    if (corrigindo === null && limpo.length >= 5)
      timer.current = setTimeout(() => gravar(limpo), 280);
  };

  /** Confirma a correção de um SKU já gravado na posição. */
  const confirmarCorrecao = () => {
    if (corrigindo === null) return;
    if (timer.current) clearTimeout(timer.current);
    const r = substituirSku(id, corrigindo, valor);
    if (r.ok) {
      somSucesso();
      toast.success(`✓ Código corrigido — SKU ${r.sku ?? ""}`, { duration: 1200 });
      setCorrigindo(null);
      setValor("");
    } else {
      somErro();
      setErro(true);
      toast.error(`✕ ${r.msg ?? "Código inválido"}`);
    }
  };


  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const dialogoDuplicidade = (
    <AlertDialog open={!!dup} onOpenChange={(o) => !o && setDup(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-warning">⚠ PRODUTO JÁ ENDEREÇADO</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-left">
              <p>
                <span className="text-[11px] uppercase">SKU</span>
                <br />
                <span className="font-mono text-lg font-bold text-foreground">{dup?.sku}</span>
              </p>
              <p>
                Este produto já está endereçado em:
                <br />
                <span className="font-semibold text-foreground">{dup?.de}</span>
              </p>
              <p>
                Você está tentando endereçar em:
                <br />
                <span className="font-semibold text-foreground">{dup?.para}</span>
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setDup(null)}>CANCELAR</AlertDialogCancel>
          {/* Na Linha de Separação a duplicidade NÃO é permitida: opção bloqueada. */}
          <Button variant="outline" disabled title="A Linha de Separação não permite duplicidade">
            DUPLICAR ENDEREÇO
          </Button>
          <AlertDialogAction
            onClick={() => {
              const sku = dup?.sku ?? "";
              setDup(null);
              if (sku) gravar(sku, true);
            }}
          >
            CONFIRMAR NOVO ENDEREÇO
          </AlertDialogAction>
        </AlertDialogFooter>

      </AlertDialogContent>
    </AlertDialog>
  );

  if (editando) {
    return (
      <>
      <div
        className={cn(
            "relative min-h-24 rounded-md border-2 bg-background p-2",
          erro ? "border-destructive" : "border-primary",
        )}
      >
        <input
          ref={ref}
          value={valor}
          onChange={(e) => digitar(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (corrigindo !== null) confirmarCorrecao();
              else gravar(valor);
            }
            if (e.key === "Escape" && corrigindo !== null) {
              setCorrigindo(null);
              setValor("");
            }
          }}
          onFocus={() => {
            bipando = true;
          }}
          onBlur={() => {
            bipando = false;
            onSelecionar(null);
          }}
          inputMode="numeric"
          pattern="\d*"
          maxLength={20}
          placeholder={
            corrigindo !== null
              ? "corrigindo…"
              : skus.length
                ? `+ código (${skus.length})`
                : "-----"
          }
          className={cn(
            "w-full bg-transparent text-center text-lg font-bold text-foreground outline-none placeholder:text-sm placeholder:text-muted-foreground/60",
            corrigindo !== null && "text-warning",
          )}
        />
        {corrigindo !== null && (
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[9px] font-bold text-warning uppercase">corrigir {corrigindo}</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={confirmarCorrecao}
              className="text-[10px] font-bold text-primary uppercase"
            >
              ✓ salvar
            </button>
          </div>
        )}
        {/* Lista recolhível: tocar no código edita; ✕ remove só ele. */}
        {corrigindo === null && skus.length > 0 && (
          <>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setListaAberta((v) => !v)}
              className="flex w-full items-center justify-between rounded bg-secondary/60 px-1 py-0.5 text-[10px] font-bold uppercase"
            >
              <span>{skus.length} código{skus.length > 1 ? "s" : ""}</span>
              <span>{listaAberta ? "▲" : "▼"}</span>
            </button>
            {listaAberta && (
              <ul className="mt-0.5 max-h-28 space-y-0.5 overflow-y-auto">
                {skus.map((s) => (
                  <li key={s} className="flex items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setCorrigindo(s);
                        setValor(s);
                        requestAnimationFrame(() => {
                          ref.current?.focus();
                          ref.current?.select();
                        });
                      }}
                      className="min-w-0 flex-1 truncate text-left text-sm font-bold text-primary underline decoration-dotted"
                      title={descPorSku.get(s) ?? ""}
                    >
                      {s}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover SKU ${s}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        moverSku(s, id, null, "remocao");
                        setValor("");
                      }}
                      className="text-[10px] font-bold text-destructive"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="flex items-center justify-between gap-1 px-0.5">
          <span className="text-[9px] text-muted-foreground">{label}</span>
          {!codigo && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={alternarCapacidade}
              className={cn(
                "text-[9px] font-semibold uppercase",
                bloqueada ? "text-warning" : "text-muted-foreground",
              )}
            >
              {bloqueada ? "liberar" : "marcar cheia"}
            </button>
          )}
          {codigo && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                limparPosicao(id);
                setValor("");
              }}
              className="text-[9px] font-semibold text-destructive uppercase"
            >
              limpar
            </button>
          )}
        </div>
      </div>
      {dialogoDuplicidade}
      </>
    );
  }

  const iniciarLongo = () => {
    if (!onLayoutInterno) return;
    abriuLongo.current = false;
    longo.current = setTimeout(() => {
      abriuLongo.current = true;
      onLayoutInterno(id);
    }, 550);
  };
  const cancelarLongo = () => {
    if (longo.current) clearTimeout(longo.current);
  };

  return (
    <div className="relative">
    <button
      type="button"
      onClick={() => {
        if (abriuLongo.current) {
          abriuLongo.current = false;
          return;
        }
        bipando = false;
        onSelecionar(edicao ? id : selecionada ? null : id);
      }}
      onPointerDown={iniciarLongo}
      onPointerUp={cancelarLongo}
      onPointerLeave={cancelarLongo}
      onContextMenu={(e) => {
        if (!onLayoutInterno) return;
        e.preventDefault();
        onLayoutInterno(id);
      }}
      className={cn(
        "min-h-24 w-full rounded-md border p-2 text-left transition-colors sm:min-h-28",
        codigo
          ? "border-success/60 bg-secondary"
          : bloqueada
            ? "border-warning bg-warning/10"
            : "border-dashed border-destructive/50 bg-background/40",
        alterada && "border-primary/70 ring-1 ring-primary/40",
        destacada && "border-accent ring-2 ring-accent",
        temLayout && "ring-1 ring-warning/60",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground">
          Posição {label}
          {temLayout ? " · sub" : ""}
        </span>
        {alterada && <Check className="size-3 text-primary" />}
      </div>
      {codigo ? (
        <>
          <p className="mt-1 flex items-center gap-1 text-lg leading-tight font-bold">
            {skus[0] ?? rotulo}
            {skus.length > 1 && (
              <span className="rounded bg-secondary px-1 text-[10px] font-bold text-muted-foreground">
                +{skus.length - 1}
              </span>
            )}
          </p>
          <p className="mt-1 line-clamp-2 text-xs leading-snug text-muted-foreground">
            {descricao || (naBaseGeral ? "Produto" : "—")}
          </p>
        </>
      ) : bloqueada ? (
        <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-warning uppercase">
          <Ban className="size-3.5" /> Cheia
        </p>
      ) : (
        <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-muted-foreground uppercase">
          <AlertTriangle className="size-3.5" /> Livre
        </p>
      )}
      {codigo && !naBaseGeral && (
        <p className="mt-1 text-xs leading-tight font-semibold text-destructive">
          SKU não encontrado na Base Geral
        </p>
      )}
    </button>
    {skus.length > 1 && (
      <div className="mt-1">
        <button
          type="button"
          onClick={() => setListaAberta((v) => !v)}
          className="flex w-full items-center justify-between rounded bg-secondary/60 px-1.5 py-0.5 text-[10px] font-bold uppercase"
        >
          <span>{skus.length} códigos</span>
          <span>{listaAberta ? "▲" : "▼"}</span>
        </button>
        {listaAberta && (
          <ul className="mt-0.5 max-h-28 space-y-0.5 overflow-y-auto rounded bg-background/60 p-1">
            {skus.map((s) => (
              <li key={s} className="leading-tight">
                <span className="font-mono text-xs font-bold">{s}</span>
                {descPorSku.get(s) && (
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {descPorSku.get(s)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
    {edicao && !codigo && (
      <button
        type="button"
        onClick={alternarCapacidade}
        className={cn(
          "absolute right-1 bottom-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase",
          bloqueada ? "bg-warning/20 text-warning" : "bg-secondary text-muted-foreground",
        )}
      >
        {bloqueada ? "liberar" : "cheia"}
      </button>
    )}
    {dialogoDuplicidade}
    </div>
  );
}
