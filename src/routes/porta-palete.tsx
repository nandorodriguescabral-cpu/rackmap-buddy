import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Minus, Plus, Search, Boxes, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extrairSku, normalizarSku } from "@/lib/sku";
import { SeloMarca } from "@/components/SeloMarca";
import { cn } from "@/lib/utils";
import { somAtencao, somErro, somSucesso } from "@/lib/sons";
import { useApp } from "@/lib/store";
import {
  carregarPortaPalete,
  exportarPortaPalete,
  rotuloEndereco,
  salvarPosicaoPP,
  type ItemPP,
  type PosicaoPP,
} from "@/lib/portapalete";

export const Route = createFileRoute("/porta-palete")({
  head: () => ({
    meta: [
      { title: "Porta-Palete — VD ROCCO" },
      {
        name: "description",
        content:
          "Mapa visual do porta-palete com até 6 SKUs por posição, bipagem, digitação manual e controle de caixas.",
      },
      { property: "og:title", content: "Porta-Palete — VD ROCCO" },
      { property: "og:description", content: "Mapa visual com 6 espaços de SKU por posição." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PortaPalete,
});

/** Fisicamente cada posição comporta até 6 SKUs/caixas. */
const SLOTS = 6;

/** Chave do agrupamento visual: Rua → Porta-Palete → Rack. */
const grupoDe = (p: PosicaoPP) =>
  rotuloEndereco({ ...p, linha: null, coluna: null }, "Porta-Palete");

function PortaPalete() {
  const { pronto, carregar, materiais, produtos } = useApp();
  const [posicoes, setPosicoes] = useState<PosicaoPP[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [destaque, setDestaque] = useState<string | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void carregarPortaPalete().then((p) => {
      setPosicoes(p);
      setCarregando(false);
    });
  }, []);

  const descricoes = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);

  const aplicar = useCallback(
    async (pos: PosicaoPP, itens: ItemPP[]) => {
      const antes = posicoes;
      setPosicoes((ps) =>
        ps.map((p) => (p.id === pos.id ? { ...p, itens: itens.filter((i) => i.caixas > 0) } : p)),
      );
      try {
        await salvarPosicaoPP(pos, itens);
      } catch (e) {
        setPosicoes(antes);
        toast.error(e instanceof Error ? e.message : "Falha ao salvar a posição");
      }
    },
    [posicoes],
  );

  const busca = termo.trim().toLowerCase();
  const skuBuscado = busca.replace(/\D/g, "").length >= 3 ? normalizarSku(busca) : "";

  /** Resultados da busca por SKU: SKU, descrição, caixas e endereço completo. */
  const resultados = useMemo(() => {
    if (!skuBuscado) return [];
    return posicoes.flatMap((p) =>
      p.itens
        .filter((i) => i.sku.includes(skuBuscado) || i.sku === skuBuscado)
        .map((i) => ({ pos: p, item: i })),
    );
  }, [posicoes, skuBuscado]);

  const filtradas = useMemo(() => {
    if (!busca) return posicoes;
    return posicoes.filter(
      (p) =>
        p.label.toLowerCase().includes(busca) ||
        p.itens.some((i) => i.sku.includes(busca) || (skuBuscado && i.sku === skuBuscado)),
    );
  }, [posicoes, busca, skuBuscado]);

  const grupos = useMemo(() => {
    const m = new Map<string, PosicaoPP[]>();
    for (const p of filtradas) {
      const k = grupoDe(p);
      const arr = m.get(k) ?? [];
      arr.push(p);
      m.set(k, arr);
    }
    return [...m.entries()];
  }, [filtradas]);

  const irPara = (id: string) => {
    setTermo("");
    setDestaque(id);
    requestAnimationFrame(() => {
      document.getElementById(`pp-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    window.setTimeout(() => setDestaque((d) => (d === id ? null : d)), 4000);
  };

  const exportar = async () => {
    setOcupado(true);
    try {
      const r = await exportarPortaPalete(posicoes);
      if (!r) {
        toast.error("Nenhuma planilha original de Porta-Palete na nuvem.");
        return;
      }
      const a = document.createElement("a");
      a.href = r.url;
      a.download = r.nome;
      a.click();
      toast.success("Arquivo gerado com a formatação original.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setOcupado(false);
    }
  };

  const ocupadas = posicoes.filter((p) => p.itens.length).length;

  return (
    <AppShell title="Porta-Palete">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Buscar SKU ou endereço (rua, rack, linha, coluna)"
            className="h-11 pl-9"
          />
        </div>
        <Button onClick={() => void exportar()} disabled={ocupado || !posicoes.length}>
          {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Exportar
        </Button>
      </div>

      {!carregando && posicoes.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {ocupadas} de {posicoes.length} posições com SKU • até {SLOTS} SKUs por posição
        </p>
      )}

      {resultados.length > 0 && (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {resultados.slice(0, 30).map(({ pos, item }) => (
            <li key={`${pos.id}-${item.sku}`}>
              <button
                type="button"
                onClick={() => irPara(pos.id)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent"
              >
                <span className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                  <SeloMarca info={undefined} />
                  {item.sku}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {descricoes.get(item.sku) || "Produto"} • {item.caixas} cx
                </span>
                <span className="shrink-0 text-[11px] font-medium text-primary">{pos.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {carregando ? (
        <div className="mt-10 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : !posicoes.length ? (
        <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <Boxes className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Nenhuma posição de Porta-Palete ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Importe a planilha do Porta-Palete em Importação de Dados para começar.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {grupos.map(([nome, lista]) => (
            <section key={nome} className="rounded-xl border border-border bg-card">
              <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <h2 className="truncate text-sm font-semibold tracking-wide uppercase">{nome}</h2>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {lista.filter((p) => p.itens.length).length}/{lista.length} ocupadas
                </span>
              </header>
              {/* rolagem horizontal interna quando o mapa é mais largo que a tela */}
              <div className="overflow-x-auto p-3">
                <div className="grid grid-flow-col grid-rows-1 gap-3 sm:grid-flow-row sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">
                  {lista.map((pos) => (
                    <CardPosicao
                      key={pos.id}
                      pos={pos}
                      descricoes={descricoes}
                      destaque={destaque === pos.id}
                      aoAplicar={aplicar}
                    />
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </AppShell>
  );
}

function CardPosicao({
  pos,
  descricoes,
  destaque,
  aoAplicar,
}: {
  pos: PosicaoPP;
  descricoes: Map<string, string>;
  destaque: boolean;
  aoAplicar: (pos: PosicaoPP, itens: ItemPP[]) => Promise<void>;
}) {
  const selos = useApp((s) => s.selos);
  const [rascunho, setRascunho] = useState<Record<number, string>>({});
  const campos = useRef<Record<number, HTMLInputElement | null>>({});

  const mudarQtd = (sku: string, delta: number) => {
    const itens = pos.itens.map((i) => (i.sku === sku ? { ...i, caixas: i.caixas + delta } : i));
    const restou = itens.find((i) => i.sku === sku);
    if (restou && restou.caixas <= 0) {
      somAtencao();
      toast.warning(`SKU ${sku} removido da posição (0 caixas)`);
    }
    void aoAplicar(pos, itens);
  };

  const remover = (sku: string) => {
    somAtencao();
    toast.warning(`SKU ${sku} removido da posição`);
    void aoAplicar(
      pos,
      pos.itens.filter((i) => i.sku !== sku),
    );
  };

  const registrar = (slot: number, bruto: string) => {
    const sku = extrairSku(bruto);
    if (!sku) {
      somErro();
      toast.error("✕ Código inválido");
      return;
    }
    if (pos.itens.some((i) => i.sku === sku)) {
      somAtencao();
      toast.warning(`⚠ SKU ${sku} já está nesta posição`);
      setRascunho((r) => ({ ...r, [slot]: "" }));
      return;
    }
    if (pos.itens.length >= SLOTS) {
      somErro();
      toast.error(`✕ Posição cheia (máximo ${SLOTS} SKUs)`);
      return;
    }
    somSucesso();
    setRascunho((r) => ({ ...r, [slot]: "" }));
    void aoAplicar(pos, [...pos.itens, { sku, caixas: 1 }]);
    // avanço automático para o próximo espaço livre
    const proximo = pos.itens.length + 1;
    if (proximo < SLOTS) requestAnimationFrame(() => campos.current[proximo]?.focus());
  };

  const vazios = Array.from({ length: Math.max(SLOTS - pos.itens.length, 0) }, (_, i) => pos.itens.length + i);

  return (
    <section
      id={`pp-${pos.id}`}
      className={cn(
        "w-[17rem] shrink-0 rounded-xl border bg-card p-3 shadow-sm transition-colors sm:w-auto",
        pos.itens.length ? "border-success/40" : "border-destructive/30",
        destaque && "ring-2 ring-primary",
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm leading-tight font-semibold break-words">{pos.label}</h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {pos.itens.length ? `${pos.itens.length} SKU(s)` : "posição vazia"}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
          {pos.itens.length}/{SLOTS}
        </span>
      </header>

      <ul className="mt-3 space-y-1.5">
        {pos.itens.map((i, idx) => (
          <li
            key={i.sku}
            className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-2 py-1.5"
          >
            <span className="w-4 shrink-0 text-center text-[10px] text-muted-foreground">{idx + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                <SeloMarca info={selos[i.sku]} />
                {i.sku}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {descricoes.get(i.sku) || "Produto"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, -1)}>
                <Minus className="size-3.5" />
              </Button>
              <span className="w-6 text-center font-mono text-sm font-semibold">{i.caixas}</span>
              <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, 1)}>
                <Plus className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-destructive"
                onClick={() => remover(i.sku)}
                aria-label={`Remover SKU ${i.sku}`}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </li>
        ))}

        {/* cada espaço livre aceita digitação manual e bipagem */}
        {vazios.map((slot) => (
          <li
            key={`vazio-${slot}`}
            className="flex items-center gap-2 rounded-lg border border-dashed border-destructive/30 px-2 py-1"
          >
            <span className="w-4 shrink-0 text-center text-[10px] text-muted-foreground">{slot + 1}</span>
            <Input
              ref={(el) => {
                campos.current[slot] = el;
              }}
              value={rascunho[slot] ?? ""}
              onChange={(e) =>
                setRascunho((r) => ({ ...r, [slot]: e.target.value.replace(/\D/g, "").slice(0, 20) }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") registrar(slot, rascunho[slot] ?? "");
              }}
              inputMode="numeric"
              placeholder="Digitar ou bipar SKU"
              className="h-8 border-0 bg-transparent px-0 font-mono text-sm shadow-none focus-visible:ring-0"
            />
          </li>
        ))}
      </ul>
      {pos.itens.length >= SLOTS && (
        <p className="mt-2 text-center text-[11px] font-medium text-destructive">
          Posição cheia — escolha outra posição
        </p>
      )}
    </section>
  );
}
