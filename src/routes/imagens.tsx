import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImageOff, Images, Loader2, Pause, Play, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { carregarImagens, estatisticasImagens, type ImagemProduto } from "@/lib/imagens";
import { resolverSku } from "@/lib/imagens-descoberta";
import type { ResultadoResolucao } from "@/lib/imagens-resolver";

export const Route = createFileRoute("/imagens")({
  head: () => ({
    meta: [
      { title: "Imagens dos produtos — VD ROCCO" },
      {
        name: "description",
        content:
          "Painel de imagens oficiais dos produtos: cobertura por SKU, processamento em lote e diagnóstico de busca.",
      },
      { property: "og:title", content: "Imagens dos produtos — VD ROCCO" },
      { property: "og:description", content: "Cobertura, processamento em lote e diagnóstico das imagens por SKU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PaginaImagens,
});

function Cartao({ titulo, valor, cor }: { titulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</p>
      <p className={`mt-1 text-2xl font-extrabold ${cor ?? "text-foreground"}`}>{valor}</p>
    </div>
  );
}

function PaginaImagens() {
  const { pronto, carregar, materiais, selos } = useApp();
  const admin = useAuth((s) => s.admin);

  const [imagens, setImagens] = useState<Record<string, ImagemProduto>>({});
  const [stats, setStats] = useState({ comImagem: 0, semImagem: 0, erros: 0, ultima: null as string | null });
  const [rodando, setRodando] = useState(false);
  const [progresso, setProgresso] = useState({ feitos: 0, total: 0, achadas: 0 });
  const pausado = useRef(false);

  const [skuTeste, setSkuTeste] = useState("");
  const [marcaTeste, setMarcaTeste] = useState("");
  const [testando, setTestando] = useState(false);
  const [diagnostico, setDiagnostico] = useState<ResultadoResolucao | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const atualizar = async () => {
    setImagens(await carregarImagens());
    setStats(await estatisticasImagens());
  };
  useEffect(() => {
    void atualizar();
  }, []);

  /** SKUs da Base Geral ainda sem consulta (nunca reprocessa "não encontrada"). */
  const pendentes = useMemo(
    () => materiais.filter((m) => /^\d{5}$/.test(m.sku) && (!imagens[m.sku] || imagens[m.sku]?.status === "erro")),
    [materiais, imagens],
  );

  const processar = async (quantidade: number) => {
    const lote = pendentes.slice(0, quantidade);
    if (!lote.length) {
      toast.info("Nenhum SKU pendente de busca");
      return;
    }
    setRodando(true);
    pausado.current = false;
    setProgresso({ feitos: 0, total: lote.length, achadas: 0 });
    let achadas = 0;
    for (let i = 0; i < lote.length; i++) {
      if (pausado.current) break;
      const m = lote[i]!;
      try {
        const r = await resolverSku({ sku: m.sku, descricao: m.descricao, marca: selos[m.sku]?.nome ?? "" });
        if (r.status === "encontrada") achadas++;
      } catch {
        // uma falha isolada nunca interrompe o lote
      }
      setProgresso({ feitos: i + 1, total: lote.length, achadas });
      await new Promise((r) => setTimeout(r, 250)); // ritmo controlado
    }
    setRodando(false);
    await atualizar();
    toast.success(`Lote finalizado: ${achadas} imagem(ns) encontrada(s)`);
  };

  const testar = async () => {
    const sku = skuTeste.replace(/\D/g, "").padStart(5, "0");
    if (!/^\d{5}$/.test(sku)) {
      toast.error("Informe um SKU de 5 dígitos");
      return;
    }
    setTestando(true);
    setDiagnostico(null);
    try {
      const descricao = materiais.find((m) => m.sku === sku)?.descricao ?? "";
      const r = await resolverSku({ sku, descricao, marca: marcaTeste || (selos[sku]?.nome ?? "") });
      setDiagnostico(r);
      await atualizar();
    } catch {
      toast.error("Não consegui consultar a fonte agora");
    } finally {
      setTestando(false);
    }
  };

  const total = materiais.length;

  return (
    <AppShell title="Imagens dos produtos">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Cartao titulo="Total de SKUs" valor={total.toLocaleString("pt-BR")} />
          <Cartao titulo="Com imagem" valor={stats.comImagem.toLocaleString("pt-BR")} cor="text-success" />
          <Cartao titulo="Sem imagem" valor={pendentes.length.toLocaleString("pt-BR")} cor="text-warning" />
          <Cartao titulo="Erros" valor={stats.erros.toLocaleString("pt-BR")} cor="text-destructive" />
        </div>
        <p className="text-xs text-muted-foreground">
          Última verificação:{" "}
          {stats.ultima ? new Date(stats.ultima).toLocaleString("pt-BR") : "nenhuma ainda"} · SKUs sem
          correspondência nas lojas oficiais: {stats.semImagem.toLocaleString("pt-BR")}
        </p>

        {admin && (
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Images className="size-5 text-primary" /> Processamento em lote
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              A busca acontece em fila, um produto por vez, apenas nas lojas oficiais das marcas. SKUs já
              consultados não são consultados de novo.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[50, 100, 500].map((n) => (
                <Button key={n} variant="outline" disabled={rodando} onClick={() => void processar(n)}>
                  <Play className="size-4" /> Processar {n}
                </Button>
              ))}
              <Button
                variant="ghost"
                disabled={!rodando}
                onClick={() => {
                  pausado.current = true;
                  toast.info("Pausando após o item atual…");
                }}
              >
                <Pause className="size-4" /> Pausar
              </Button>
            </div>
            {rodando && (
              <p className="mt-3 flex items-center gap-2 text-sm">
                <Loader2 className="size-4 animate-spin text-primary" />
                {progresso.feitos}/{progresso.total} processados · {progresso.achadas} encontradas
              </p>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Search className="size-5 text-primary" /> Testar imagem
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              className="w-40"
              inputMode="numeric"
              placeholder="Digite o SKU"
              value={skuTeste}
              onChange={(e) => setSkuTeste(e.target.value)}
            />
            <Input
              className="w-56"
              placeholder="Marca (opcional)"
              value={marcaTeste}
              onChange={(e) => setMarcaTeste(e.target.value)}
            />
            <Button onClick={() => void testar()} disabled={testando}>
              {testando ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Buscar imagem
            </Button>
          </div>

          {diagnostico && (
            <div className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr]">
              <div className="flex size-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/40">
                {diagnostico.urlImagem ? (
                  <img
                    src={diagnostico.urlThumb || diagnostico.urlImagem}
                    alt={diagnostico.nome || `Produto ${diagnostico.sku}`}
                    className="size-full object-contain"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                    <ImageOff className="size-6" /> Imagem não encontrada
                  </span>
                )}
              </div>
              <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">SKU original</dt>
                <dd className="font-semibold">{diagnostico.sku}</dd>
                <dt className="text-muted-foreground">Código pesquisado</dt>
                <dd className="font-semibold">{diagnostico.codigoMarca || "—"}</dd>
                <dt className="text-muted-foreground">Marca</dt>
                <dd>{diagnostico.marca || "—"}</dd>
                <dt className="text-muted-foreground">Produto encontrado</dt>
                <dd>{diagnostico.nome || "—"}</dd>
                <dt className="text-muted-foreground">Fonte</dt>
                <dd>{diagnostico.fonte || "—"}</dd>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="font-semibold uppercase">{diagnostico.status}</dd>
                <dt className="text-muted-foreground">Confiança</dt>
                <dd className="uppercase">{diagnostico.confianca}</dd>
                <dt className="text-muted-foreground">URL da imagem</dt>
                <dd className="break-all text-xs">{diagnostico.urlImagem || "—"}</dd>
                <dt className="text-muted-foreground">Tempo de busca</dt>
                <dd>{diagnostico.duracaoMs} ms</dd>
                {diagnostico.erro && (
                  <>
                    <dt className="text-muted-foreground">Detalhe</dt>
                    <dd className="text-destructive">{diagnostico.erro}</dd>
                  </>
                )}
              </dl>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
