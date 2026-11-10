import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronDown, Loader2, MapPin, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/store";
import { indicadoresProdutos } from "@/lib/indicadores";
import { skusDaPosicao } from "@/lib/sku";
import { cn } from "@/lib/utils";
import {
  itensFolhaEnderecamento,
  listarHistoricoBaseGeral,
  listarMovimentacoes,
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
  const { pronto, carregar, posicoes, materiais, definirCodigo } = useApp();
  const [itens, setItens] = useState<Movimentacao[]>([]);
  const [movsUltimaImportacao, setMovsUltimaImportacao] = useState<Movimentacao[]>([]);
  const [historico, setHistorico] = useState<HistoricoBaseGeral[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [ruaSelecionada, setRuaSelecionada] = useState<string | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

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
    () => new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo))),
    [posicoes],
  );

  const indicadores = useMemo(
    () => indicadoresProdutos(materiais, posicoes),
    [materiais, posicoes],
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
    () => itensFolhaEnderecamento(movsUltimaImportacao, posicoes, materiais),
    [movsUltimaImportacao, posicoes, materiais],
  );

  // A lista operacional só mostra SKUs ainda sem endereço oficial.
  const itensParaEnderecar = useMemo(
    () => itensFolha.filter((item) => !skusOficiais.has(item.sku)),
    [itensFolha, skusOficiais],
  );

  // Respeita a capacidade operacional definida para cada posição: até 6 SKUs.
  const posicoesDisponiveis = useMemo(
    () => posicoes.filter((p) => p.status !== "cheia" && skusDaPosicao(p.codigo).length < 6),
    [posicoes],
  );

  const ruasDisponiveis = useMemo(
    () => [...new Set(posicoesDisponiveis.map((p) => p.estacao))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })),
    [posicoesDisponiveis],
  );

  const abrirSelecao = (sku: string) => {
    if (itemAberto === sku) {
      setItemAberto(null);
      setRuaSelecionada(null);
      return;
    }
    setItemAberto(sku);
    setRuaSelecionada(ruasDisponiveis[0] ?? null);
  };

  const enderecarSku = (sku: string, posId: string) => {
    const resultado = definirCodigo(posId, sku);
    if (!resultado.ok) {
      toast.error(resultado.msg || "Não foi possível endereçar este SKU.");
      return;
    }
    const destino = posicoes.find((p) => p.id === posId);
    const endereco = destino
      ? " em Rua " + destino.estacao.replace(/^rua\\s*/i, "") + " · Rack " + destino.rack + " · Linha " + destino.linha + " · Coluna " + destino.coluna
      : "";
    toast.success(sku + " endereçado" + endereco + ".");
    setItemAberto(null);
    setRuaSelecionada(null);
  };

  const gruposEnderecamento = [
    { tipo: "NOVO SKU" as const, titulo: "Novos SKUs", descricao: "Produtos recém-incluídos na Base Geral", cor: "border-l-sky-500", badge: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
    { tipo: "AUMENTO NO PDV" as const, titulo: "Aumentos no PDV", descricao: "Produtos com aumento e referência no PDV", cor: "border-l-amber-500", badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
    { tipo: "SEM ENDEREÇO" as const, titulo: "Não endereçados", descricao: "SKUs com estoque físico sem posição oficial", cor: "border-l-rose-500", badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  ];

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
          <div className="ml-auto flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-xs font-semibold text-primary">
            <MapPin className="size-4" /> {itensParaEnderecar.length} SKUs aguardando endereço
          </div>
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


      <section className="mt-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Central de endereçamento</h2>
            <p className="text-xs text-muted-foreground">Selecione a rua e depois a posição para registrar o endereço oficial do SKU.</p>
          </div>
          <span className="text-xs text-muted-foreground">{itensParaEnderecar.length} pendentes nesta lista</span>
        </div>

        {carregando ? (
          <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Carregando SKUs para endereçamento...</div>
        ) : itensParaEnderecar.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto size-7 text-success" />
            <p className="mt-2 text-sm font-semibold">Nenhum SKU aguardando endereço</p>
            <p className="mt-1 text-xs text-muted-foreground">Os SKUs desta lista já possuem endereço oficial ou não há novas pendências.</p>
          </div>
        ) : (
          gruposEnderecamento.map((grupo) => {
            const grupoItens = itensParaEnderecar.filter((item) => item.tipo === grupo.tipo);
            if (!grupoItens.length) return null;
            return (
              <div key={grupo.tipo} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold">{grupo.titulo}</h3>
                    <p className="text-[11px] text-muted-foreground">{grupo.descricao}</p>
                  </div>
                  <span className={cn("shrink-0 rounded-md px-2 py-1 text-xs font-bold", grupo.badge)}>{grupoItens.length}</span>
                </div>
                <div className="divide-y divide-border">
                  {grupoItens.map((item) => {
                    const aberto = itemAberto === item.sku;
                    const posicoesDaRua = posicoesDisponiveis.filter((p) => p.estacao === ruaSelecionada);
                    return (
                      <article key={item.sku} className={cn("border-l-[3px] px-3 py-3", grupo.cor)}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-extrabold tracking-wide">{item.sku}</span>
                              <span className={cn("rounded px-1.5 py-0.5 text-[9px] font-bold uppercase", grupo.badge)}>{grupo.tipo}</span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-foreground">{item.descricao || "Sem descrição cadastrada"}</p>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                              <span>Estoque físico: <b className="text-foreground">{item.atual.toLocaleString("pt-BR")}</b></span>
                              {item.tipo === "AUMENTO NO PDV" && <span>Aumento: <b className="text-foreground">{item.quantidade.toLocaleString("pt-BR")}</b></span>}
                              {item.enderecoPdv && <span>Referência PDV: {item.enderecoPdv}</span>}
                            </div>
                          </div>
                          <Button size="sm" variant={aberto ? "secondary" : "outline"} className="h-8 shrink-0 text-xs" onClick={() => abrirSelecao(item.sku)}>
                            {aberto ? "Fechar seleção" : "Selecionar endereço"}
                            <ChevronDown className={cn("ml-1 size-3.5 transition-transform", aberto && "rotate-180")} />
                          </Button>
                        </div>

                        {aberto && (
                          <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">1. Selecione a rua</p>
                            {ruasDisponiveis.length ? (
                              <div className="flex flex-wrap gap-2">
                                {ruasDisponiveis.map((rua) => (
                                  <button key={rua} type="button" onClick={() => setRuaSelecionada(rua)} className={cn("rounded-lg border px-3 py-2 text-xs font-bold transition-colors", ruaSelecionada === rua ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/50")}>
                                    {/^rua\s*/i.test(rua) ? rua : "Rua " + rua}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">Não há posições disponíveis na estrutura atual.</p>
                            )}

                            <div className="mt-4">
                              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">2. Escolha a posição</p>
                              {ruaSelecionada && posicoesDaRua.length ? (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                  {posicoesDaRua.map((posicao) => {
                                    const ocupados = skusDaPosicao(posicao.codigo).length;
                                    return (
                                      <button key={posicao.id} type="button" onClick={() => enderecarSku(item.sku, posicao.id)} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/5">
                                        <span className="min-w-0">
                                          <span className="block text-xs font-bold">Rack {posicao.rack} · Linha {posicao.linha} · Coluna {posicao.coluna}</span>
                                          <span className="mt-0.5 block text-[10px] text-muted-foreground">{ocupados ? ocupados + "/6 SKUs na posição" : "Posição vazia"}</span>
                                        </span>
                                        <MapPin className="size-4 shrink-0 text-primary" />
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : ruaSelecionada ? (
                                <p className="text-xs text-muted-foreground">Esta rua não possui posições disponíveis no momento.</p>
                              ) : (
                                <p className="text-xs text-muted-foreground">Selecione uma rua para visualizar as posições.</p>
                              )}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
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
