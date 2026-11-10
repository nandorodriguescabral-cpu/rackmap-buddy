import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/store";
import { indicadoresProdutos } from "@/lib/indicadores";
import { listarLayouts } from "@/lib/layout-interno";
import { carregarCaixas } from "@/lib/caixas";
import { skusDaPosicao } from "@/lib/sku";
import { cn } from "@/lib/utils";
import {
  itensFolhaEnderecamento,
  listarHistoricoBaseGeral,
  listarMovimentacoes,
  planilhaEnderecamento,
  type HistoricoBaseGeral,
  type Movimentacao,
} from "@/lib/movimentacao";

export const Route = createFileRoute("/movimentacao")({
  head: () => ({
    meta: [
      { title: "Movimentação — VD AMS" },
      {
        name: "description",
        content:
          "Entradas e reduções da Base Geral, histórico de importações e folha operacional de endereçamento.",
      },
      { property: "og:title", content: "Movimentação — VD AMS" },
      {
        property: "og:description",
        content: "Acompanhe entradas, reduções e SKUs que precisam de endereçamento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MovimentacaoPage,
});

type Filtro = "todos" | "entrada" | "reducao" | "enderecados" | "nao_enderecados";

function MovimentacaoPage() {
  const { pronto, carregar, posicoes, materiais, ultimaSync } = useApp();
  const [enderecadosExtras, setEnderecadosExtras] = useState<string[]>([]);
  const [itens, setItens] = useState<Movimentacao[]>([]);
  const [movsUltimaImportacao, setMovsUltimaImportacao] = useState<Movimentacao[]>([]);
  const [historico, setHistorico] = useState<HistoricoBaseGeral[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);
  useEffect(() => {
    let ativo = true;
    void Promise.all([
      listarLayouts().catch(() => []),
      carregarCaixas().catch(() => []),
    ]).then(([layouts, caixas]) => {
      if (!ativo) return;
      setEnderecadosExtras([
        ...layouts.flatMap((layout) => layout.subposicoes.map((sub) => sub.sku)),
        ...caixas.map((caixa) => caixa.sku).filter(Boolean),
      ]);
    });
    return () => { ativo = false; };
  }, [ultimaSync]);

  const buscar = async () => {
    setCarregando(true);
    try {
      const imports = await listarHistoricoBaseGeral();
      const [todas, ultima] = await Promise.all([
        listarMovimentacoes(),
        imports[0]?.loteId ? listarMovimentacoes(1000, imports[0].loteId) : Promise.resolve([]),
      ]);
      setHistorico(imports);
      setItens(todas);
      setMovsUltimaImportacao(ultima);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui carregar as movimentações");
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void buscar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skusOficiais = useMemo(
    () => new Set([
      ...posicoes.flatMap((p) => skusDaPosicao(p.codigo)),
      ...enderecadosExtras,
    ]),
    [posicoes, enderecadosExtras],
  );

  const indicadores = useMemo(
    () => indicadoresProdutos(materiais, posicoes, [], enderecadosExtras),
    [materiais, posicoes, enderecadosExtras],
  );

  const lista = useMemo(() => {
    const t = termo.trim().toLowerCase();
    return itens.filter((m) => {
      if (t && !m.sku.includes(t) && !m.descricao.toLowerCase().includes(t)) return false;
      if (de && m.data_movimentacao < de) return false;
      if (ate && m.data_movimentacao > ate) return false;
      if (filtro === "entrada" && m.tipo !== "entrada") return false;
      if (filtro === "reducao" && m.tipo !== "reducao") return false;
      if (filtro === "enderecados" && !skusOficiais.has(m.sku)) return false;
      if (filtro === "nao_enderecados" && skusOficiais.has(m.sku)) return false;
      return true;
    });
  }, [itens, termo, de, ate, filtro, skusOficiais]);

  const kpis = useMemo(() => {
    const entradas = lista.filter((m) => m.tipo === "entrada");
    const unidades = entradas.reduce((s, m) => s + m.quantidade, 0);
    const skus = new Set(entradas.map((m) => m.sku));
    return {
      skus: skus.size,
      unidades,
      sem: indicadores.emEstoqueSemEndereco,
      com: indicadores.emEstoqueEnderecados,
    };
  }, [lista, indicadores]);

  const itensFolha = useMemo(
    () => itensFolhaEnderecamento(movsUltimaImportacao, posicoes, materiais, enderecadosExtras),
    [movsUltimaImportacao, posicoes, materiais, enderecadosExtras],
  );

  const exportar = () => {
    if (!itensFolha.length) {
      toast.info("Não há SKUs novos, aumentos no PDV ou produtos em estoque sem endereço.");
      return;
    }
    const ultimaImportacao = historico[0];
    const nomeArquivo = ultimaImportacao?.nome_arquivo || "Base Geral atual";
    const dataImportacao = ultimaImportacao?.created_at || new Date().toISOString();
    const blob = planilhaEnderecamento(itensFolha, nomeArquivo, dataImportacao);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VD-AMS-Enderecamento-${new Date(dataImportacao).toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Folha gerada com ${itensFolha.length} SKU(s) para endereçamento.`);
  };

  const filtros: { id: Filtro; rotulo: string }[] = [
    { id: "todos", rotulo: "Todos" },
    { id: "entrada", rotulo: "Entradas" },
    { id: "reducao", rotulo: "Reduções" },
    { id: "enderecados", rotulo: "Endereçados" },
    { id: "nao_enderecados", rotulo: "Não endereçados" },
  ];

  return (
    <AppShell title="Movimentação">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="SKUs com entrada" valor={kpis.skus} />
        <Kpi rotulo="Unidades adicionadas" valor={kpis.unidades} />
        <Kpi rotulo="Sem endereço oficial" valor={kpis.sem} />
        <Kpi rotulo="Com endereço oficial" valor={kpis.com} />
      </div>

      <section className="mt-4 rounded-xl border border-border bg-card p-3 shadow-sm">
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            Histórico de importações da Base Geral
            <span className="ml-2 text-xs font-normal text-muted-foreground">({historico.length} registros)</span>
          </summary>
          {historico.length ? (
            <div className="mt-3 divide-y divide-border">
              {historico.map((h) => (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{h.nome_arquivo}</p>
                    <p className="text-muted-foreground">
                      {new Date(h.created_at).toLocaleString("pt-BR")} · {h.usuario_nome || "Usuário não identificado"}
                    </p>
                  </div>
                  <p className="text-muted-foreground">
                    {h.status === "snapshot"
                      ? `${h.total_registros.toLocaleString("pt-BR")} SKUs no snapshot histórico`
                      : `${h.validos.toLocaleString("pt-BR")} válidos · ${h.novos.toLocaleString("pt-BR")} novos · ${h.alteracoes.toLocaleString("pt-BR")} alterados`}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">Nenhuma importação da Base Geral registrada ainda.</p>
          )}
        </details>
      </section>

      <section className="mt-3 rounded-xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="SKU ou descrição"
            className="h-10 w-full sm:w-64"
          />
          <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="h-10 w-40" />
          <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="h-10 w-40" />
          <Button variant="outline" size="sm" onClick={() => void buscar()} disabled={carregando}>
            {carregando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Atualizar
          </Button>
          <Button size="sm" className="ml-auto" onClick={exportar} disabled={!historico.length || !itensFolha.length}>
            <Download className="size-4" /> Folha de endereçamento
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {filtros.map((f) => (
            <button
              key={f.id}
              onClick={() => setFiltro(f.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                filtro === f.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
      </section>

      {carregando ? (
        <p className="mt-6 text-sm text-muted-foreground">Carregando movimentações...</p>
      ) : !lista.length ? (
        <p className="mt-6 text-sm text-muted-foreground">
          Nenhuma movimentação encontrada. Elas são geradas ao importar uma nova Base Geral.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {lista.map((m) => (
            <li key={m.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                    m.tipo === "entrada" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
                  )}
                >
                  {m.tipo === "entrada" ? (
                    <ArrowUpRight className="size-5" />
                  ) : (
                    <ArrowDownRight className="size-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {m.sku} · {m.descricao || "Sem descrição"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {m.tipo === "entrada" ? "Entrada" : "Redução"} de {m.quantidade.toLocaleString("pt-BR")} un ·{" "}
                    {m.quantidade_anterior.toLocaleString("pt-BR")} → {m.quantidade_atual.toLocaleString("pt-BR")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {new Date(m.data_movimentacao + "T12:00:00").toLocaleDateString("pt-BR")} · {m.nome_arquivo}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase",
                    skusOficiais.has(m.sku)
                      ? "bg-success/10 text-success"
                      : "bg-warning/10 text-warning",
                  )}
                >
                  {skusOficiais.has(m.sku) ? "Endereçado" : "Sem endereço"}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}

function Kpi({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-xl font-bold">{valor.toLocaleString("pt-BR")}</p>
    </div>
  );
}
