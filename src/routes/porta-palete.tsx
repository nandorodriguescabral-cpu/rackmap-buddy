import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Minus, Plus, Search, Upload, Boxes } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extrairSku } from "@/lib/sku";
import { SeloMarca } from "@/components/SeloMarca";
import { somAtencao, somErro, somSucesso } from "@/lib/sons";
import { useApp } from "@/lib/store";
import {
  analisarPortaPalete,
  carregarPortaPalete,
  celulaDeSkus,
  confirmarImportacaoPP,
  exportarPortaPalete,
  salvarPosicaoPP,
  type ItemPP,
  type PosicaoPP,
  type PreviaPP,
} from "@/lib/portapalete";

export const Route = createFileRoute("/porta-palete")({
  head: () => ({
    meta: [
      { title: "Porta-Palete — RackMap Buddy" },
      {
        name: "description",
        content:
          "Controle das posições de porta-palete com múltiplos SKUs por posição e quantidade de caixas por SKU.",
      },
      { property: "og:title", content: "Porta-Palete — RackMap Buddy" },
      { property: "og:description", content: "Múltiplos SKUs por posição e controle de caixas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PortaPalete,
});

/** Fisicamente cada coluna comporta até 6 posições/caixas. */
const SLOTS = 6;

function PortaPalete() {
  const { pronto, carregar, materiais } = useApp();
  const [posicoes, setPosicoes] = useState<PosicaoPP[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [previa, setPrevia] = useState<{ p: PreviaPP; buf: ArrayBuffer } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const inputFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void carregarPortaPalete().then((p) => {
      setPosicoes(p);
      setCarregando(false);
    });
  }, []);

  const descricoes = useMemo(() => new Map(materiais.map((m) => [m.sku, m.descricao])), [materiais]);

  const filtradas = useMemo(() => {
    const t = termo.trim().toLowerCase();
    if (!t) return posicoes.slice(0, 200);
    return posicoes
      .filter((p) => p.label.toLowerCase().includes(t) || p.itens.some((i) => i.sku.includes(t)))
      .slice(0, 200);
  }, [posicoes, termo]);

  const aplicar = async (pos: PosicaoPP, itens: ItemPP[]) => {
    const antes = posicoes;
    setPosicoes((ps) => ps.map((p) => (p.id === pos.id ? { ...p, itens: itens.filter((i) => i.caixas > 0) } : p)));
    try {
      await salvarPosicaoPP(pos, itens);
    } catch (e) {
      setPosicoes(antes);
      toast.error(e instanceof Error ? e.message : "Falha ao salvar a posição");
    }
  };

  const escolherArquivo = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      setPrevia({ p: analisarPortaPalete(buf, file.name, posicoes), buf });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Planilha inválida");
    }
  };

  const confirmar = async () => {
    if (!previa) return;
    setOcupado(true);
    try {
      await confirmarImportacaoPP(previa.p, previa.buf);
      setPosicoes(await carregarPortaPalete());
      setPrevia(null);
      toast.success("Planilha do Porta-Palete importada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha na importação");
    } finally {
      setOcupado(false);
    }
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

  return (
    <AppShell title="Porta-Palete">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Posição ou SKU"
            className="h-11 pl-9"
          />
        </div>
        <input
          ref={inputFile}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void escolherArquivo(f);
            e.target.value = "";
          }}
        />
        <Button variant="outline" onClick={() => inputFile.current?.click()}>
          <Upload className="size-4" /> Importar planilha
        </Button>
        <Button onClick={() => void exportar()} disabled={ocupado || !posicoes.length}>
          {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Exportar
        </Button>
      </div>

      {previa && (
        <div className="mt-4 rounded-xl border border-border bg-card p-4 shadow-sm">
          <h2 className="text-sm font-semibold">Pré-visualização — {previa.p.nomeArquivo}</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Posições", previa.p.posicoes.length],
              ["Novas", previa.p.novos],
              ["Alteradas", previa.p.alterados],
              ["Removidas", previa.p.removidos],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">{k}</p>
                <p className="text-xl font-semibold">{Number(v).toLocaleString("pt-BR")}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" onClick={() => setPrevia(null)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button onClick={() => void confirmar()} disabled={ocupado}>
              {ocupado && <Loader2 className="size-4 animate-spin" />} Confirmar importação
            </Button>
          </div>
        </div>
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
            Importe a planilha própria do Porta-Palete para começar.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtradas.map((pos) => (
            <CardPosicao key={pos.id} pos={pos} descricoes={descricoes} aoAplicar={aplicar} />
          ))}
        </div>
      )}
    </AppShell>
  );
}

function CardPosicao({
  pos,
  descricoes,
  aoAplicar,
}: {
  pos: PosicaoPP;
  descricoes: Map<string, string>;
  aoAplicar: (pos: PosicaoPP, itens: ItemPP[]) => Promise<void>;
}) {
  const [novo, setNovo] = useState("");
  const selos = useApp((s) => s.selos);

  const mudarQtd = (sku: string, delta: number) => {
    const itens = pos.itens.map((i) => (i.sku === sku ? { ...i, caixas: i.caixas + delta } : i));
    const restou = itens.find((i) => i.sku === sku);
    if (restou && restou.caixas <= 0) {
      somAtencao();
      toast.warning(`SKU ${sku} removido da posição (0 caixas)`);
    }
    void aoAplicar(pos, itens);
  };

  const adicionar = (bruto: string) => {
    const sku = extrairSku(bruto);
    if (!sku) {
      somErro();
      toast.error("✕ Código inválido");
      return;
    }
    if (pos.itens.some((i) => i.sku === sku)) {
      somAtencao();
      toast.warning(`⚠ SKU ${sku} já está nesta posição`);
      setNovo("");
      return;
    }
    if (pos.itens.length >= SLOTS) {
      somErro();
      toast.error(`✕ Posição cheia (máximo ${SLOTS} SKUs)`);
      return;
    }
    somSucesso();
    setNovo("");
    void aoAplicar(pos, [...pos.itens, { sku, caixas: 1 }]);
  };

  return (
    <section className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{pos.label}</h2>
          <p className="font-mono text-[11px] text-muted-foreground">
            {celulaDeSkus(pos.itens) || "posição vazia"}
          </p>
        </div>
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
          {pos.itens.length}/{SLOTS}
        </span>
      </header>

      <ul className="mt-3 space-y-1.5">
        {pos.itens.map((i) => (
          <li
            key={i.sku}
            className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-2 py-1.5"
          >
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                <SeloMarca info={selos[i.sku]} />
                {i.sku}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {descricoes.get(i.sku) || "Produto"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, -1)}>
                <Minus className="size-3.5" />
              </Button>
              <span className="w-7 text-center font-mono text-sm font-semibold">{i.caixas}</span>
              <Button variant="outline" size="icon" className="size-7" onClick={() => mudarQtd(i.sku, 1)}>
                <Plus className="size-3.5" />
              </Button>
            </div>
          </li>
        ))}
        {Array.from({ length: Math.max(SLOTS - pos.itens.length, 0) }).map((_, i) => (
          <li
            key={`vazio-${i}`}
            className="rounded-lg border border-dashed border-destructive/30 px-2 py-1 text-[11px] text-muted-foreground"
          >
            livre
          </li>
        ))}
      </ul>

      <Input
        value={novo}
        onChange={(e) => setNovo(e.target.value.replace(/\D/g, "").slice(0, 20))}
        onKeyDown={(e) => {
          if (e.key === "Enter") adicionar(novo);
        }}
        inputMode="numeric"
        placeholder="Bipar SKU para adicionar"
        className="mt-3 h-9 font-mono"
      />
    </section>
  );
}
