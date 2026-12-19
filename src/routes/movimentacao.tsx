import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, Loader2, MapPin, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/store";
import { indicadoresProdutos } from "@/lib/indicadores";
import { estoqueFisicoBase } from "@/lib/materiais";
import { skusDaPosicao } from "@/lib/sku";
import { cn } from "@/lib/utils";
import {
  itensFolhaEnderecamento,
  listarHistoricoBaseGeral,
  listarMovimentacoes,
  listarSnapshotsBaseGeralPeriodo,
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
          "Entradas, reduções e endereçamento operacional de SKUs diretamente no VD AMS.",
      },
      { property: "og:title", content: "Movimentação — VD AMS" },
      {
        property: "og:description",
        content: "Acompanhe movimentações e enderece SKUs diretamente no sistema.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MovimentacaoPage,
});

type Filtro = "todos" | "entrada" | "reducao" | "enderecados" | "nao_enderecados";
type AbaMovimentacao = "enderecamento" | "movimentacoes" | "analise_saidas";
const dataLocal = (valor: string) => new Date(valor).toLocaleDateString("pt-BR");
const dataISO = (valor: Date) =>
  `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, "0")}-${String(valor.getDate()).padStart(2, "0")}`;

function MovimentacaoPage() {
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const posicoes = useApp((s) => s.posicoes);
  const materiais = useApp((s) => s.materiais);
  const definirCodigo = useApp((s) => s.definirCodigo);
  const [itens, setItens] = useState<Movimentacao[]>([]);
  const [movsUltimaImportacao, setMovsUltimaImportacao] = useState<Movimentacao[]>([]);
  const [abaAtiva, setAbaAtiva] = useState<AbaMovimentacao>("enderecamento");
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [movimentosPorDia, setMovimentosPorDia] = useState<Record<string, Movimentacao[]>>({});
  const [carregandoDia, setCarregandoDia] = useState(false);
  const [historico, setHistorico] = useState<HistoricoBaseGeral[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [ruaSelecionada, setRuaSelecionada] = useState<string>("");
  const [rackSelecionado, setRackSelecionado] = useState<string>("");
  const [linhaSelecionada, setLinhaSelecionada] = useState<string>("");
  const [colunaSelecionada, setColunaSelecionada] = useState<string>("");
  const [abaAnalise, setAbaAnalise] = useState<"mais" | "menos" | "sem" | "historico">("mais");
  const [analiseDe, setAnaliseDe] = useState(() => {
    const data = new Date();
    data.setDate(data.getDate() - 30);
    return dataISO(data);
  });
  const [analiseAte, setAnaliseAte] = useState(() => dataISO(new Date()));
  const [analiseTermo, setAnaliseTermo] = useState("");
  const [snapshotsAnalise, setSnapshotsAnalise] = useState<Awaited<ReturnType<typeof listarSnapshotsBaseGeralPeriodo>>>([]);
  const [carregandoAnalise, setCarregandoAnalise] = useState(false);
  const [limiteAnalise, setLimiteAnalise] = useState(100);

  const buscarAnalise = async () => {
    if (!analiseDe || !analiseAte || analiseDe > analiseAte) {
      toast.error("Informe um período válido para analisar as saídas.");
      return;
    }
    setCarregandoAnalise(true);
    try {
      const dados = await listarSnapshotsBaseGeralPeriodo(analiseDe, analiseAte);
      setSnapshotsAnalise(dados);
      setLimiteAnalise(100);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui carregar a análise de saídas.");
    } finally {
      setCarregandoAnalise(false);
    }
  };

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const buscar = async () => {
    setCarregando(true);
    try {
      const imports = await listarHistoricoBaseGeral();
      const ultima = imports[0]?.loteId ? await listarMovimentacoes(1000, imports[0].loteId) : [];
      setHistorico(imports);
      setItens([]);
      setMovsUltimaImportacao(ultima);
      setMovimentosPorDia({});
      setDiaAberto(null);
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

  useEffect(() => {
    if (abaAtiva === "analise_saidas") void buscarAnalise();
    // Carrega a análise somente quando sua subaba é aberta ou o período muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abaAtiva, analiseDe, analiseAte]);


  const gruposPorDia = useMemo(() => {
    const grupos = new Map<string, HistoricoBaseGeral[]>();
    for (const registro of historico) {
      const dia = dataLocal(registro.created_at);
      grupos.set(dia, [...(grupos.get(dia) ?? []), registro]);
    }
    return [...grupos.entries()].map(([dia, registros]) => ({ dia, registros }));
  }, [historico]);

  const abrirDia = async (dia: string, registros: HistoricoBaseGeral[]) => {
    if (diaAberto === dia) {
      setDiaAberto(null);
      setItens([]);
      return;
    }
    setDiaAberto(dia);
    setTermo("");
    setFiltro("todos");
    setDe("");
    setAte("");
    if (movimentosPorDia[dia]) {
      setItens(movimentosPorDia[dia]);
      return;
    }
    setCarregandoDia(true);
    try {
      const lotes = await Promise.all(
        registros.filter((r) => r.loteId).map((r) => listarMovimentacoes(1000, r.loteId!)),
      );
      const unicos = new Map<string, Movimentacao>();
      for (const mov of lotes.flat()) unicos.set(mov.id, mov);
      const movimentos = [...unicos.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
      setMovimentosPorDia((atual) => ({ ...atual, [dia]: movimentos }));
      setItens(movimentos);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui carregar as movimentações deste dia");
      setItens([]);
    } finally {
      setCarregandoDia(false);
    }
  };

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


  const produtosAnalise = useMemo(() => {
    const enderecosPorSku = new Map<string, string[]>();
    for (const posicao of posicoes) {
      const endereco = `Rua ${posicao.estacao.replace(/^rua\\s*/i, "")} · Rack ${posicao.rack} · Linha ${posicao.linha} · Coluna ${posicao.coluna}`;
      for (const sku of skusDaPosicao(posicao.codigo)) {
        const enderecos = enderecosPorSku.get(sku) ?? [];
        if (!enderecos.includes(endereco)) enderecos.push(endereco);
        enderecosPorSku.set(sku, enderecos);
      }
    }
    const reducoes = new Map<string, number>();
    const comparaveis = new Set<string>();
    for (let indice = 1; indice < snapshotsAnalise.length; indice++) {
      const anterior = snapshotsAnalise[indice - 1]!.estoques;
      const atual = snapshotsAnalise[indice]!.estoques;
      for (const [sku, saldoAtual] of Object.entries(atual)) {
        if (!Object.prototype.hasOwnProperty.call(anterior, sku)) continue;
        comparaveis.add(sku);
        const saldoAnterior = anterior[sku] ?? 0;
        if (saldoAtual < saldoAnterior) {
          reducoes.set(sku, (reducoes.get(sku) ?? 0) + saldoAnterior - saldoAtual);
        }
      }
    }
    return materiais
      .map((material) => ({
        sku: material.sku,
        descricao: material.descricao,
        enderecos: enderecosPorSku.get(material.sku) ?? [],
        estoque: estoqueFisicoBase(material) ?? 0,
        saidas: reducoes.get(material.sku) ?? 0,
        comparavel: comparaveis.has(material.sku),
      }))
      .filter((produto) => produto.estoque > 0)
      .sort((a, b) => a.saidas - b.saidas || a.sku.localeCompare(b.sku));
  }, [materiais, posicoes, snapshotsAnalise]);

  const produtosAnaliseVisiveis = useMemo(() => {
    const termoBusca = analiseTermo.trim().toLocaleLowerCase("pt-BR");
    let lista = produtosAnalise.filter((produto) =>
      (!termoBusca || produto.sku.toLocaleLowerCase("pt-BR").includes(termoBusca) ||
      produto.descricao.toLocaleLowerCase("pt-BR").includes(termoBusca)),
    );
    if (abaAnalise === "sem") lista = lista.filter((produto) => produto.comparavel && produto.saidas === 0);
    if (abaAnalise === "menos") lista = lista.filter((produto) => produto.comparavel && produto.saidas > 0);
    if (abaAnalise === "mais") lista = lista.filter((produto) => produto.comparavel && produto.saidas > 0).sort((a, b) => b.saidas - a.saidas || a.sku.localeCompare(b.sku));
    if (abaAnalise === "historico") lista = lista.filter((produto) => !produto.comparavel);
    return lista;
  }, [produtosAnalise, analiseTermo, abaAnalise]);

  const resumoAnalise = useMemo(() => ({
    emEstoque: produtosAnalise.length,
    semSaida: produtosAnalise.filter((produto) => produto.comparavel && produto.saidas === 0).length,
    comSaida: produtosAnalise.filter((produto) => produto.comparavel && produto.saidas > 0).length,
    semHistorico: produtosAnalise.filter((produto) => !produto.comparavel).length,
    unidadesSaida: produtosAnalise.reduce((total, produto) => total + produto.saidas, 0),
  }), [produtosAnalise]);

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

  const ordenar = (valores: string[]) =>
    valores.sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));

  const ruasDisponiveis = useMemo(
    () => ordenar([...new Set(posicoesDisponiveis.map((p) => p.estacao))]),
    [posicoesDisponiveis],
  );

  const posicoesDaRua = useMemo(
    () => posicoesDisponiveis.filter((p) => p.estacao === ruaSelecionada),
    [posicoesDisponiveis, ruaSelecionada],
  );
  const racksDisponiveis = useMemo(
    () => ordenar([...new Set(posicoesDaRua.map((p) => String(p.rack)))]),
    [posicoesDaRua],
  );
  const posicoesDoRack = useMemo(
    () => posicoesDaRua.filter((p) => String(p.rack) === rackSelecionado),
    [posicoesDaRua, rackSelecionado],
  );
  const linhasDisponiveis = useMemo(
    () => ordenar([...new Set(posicoesDoRack.map((p) => p.linha))]),
    [posicoesDoRack],
  );
  const posicoesDaLinha = useMemo(
    () => posicoesDoRack.filter((p) => p.linha === linhaSelecionada),
    [posicoesDoRack, linhaSelecionada],
  );
  const colunasDisponiveis = useMemo(
    () => ordenar([...new Set(posicoesDaLinha.map((p) => p.coluna))]),
    [posicoesDaLinha],
  );
  const posicaoSelecionada = posicoesDaLinha.find((p) => p.coluna === colunaSelecionada) ?? null;

  const limparSelecao = () => {
    setRuaSelecionada("");
    setRackSelecionado("");
    setLinhaSelecionada("");
    setColunaSelecionada("");
  };

  const abrirSelecao = (sku: string) => {
    if (itemAberto === sku) {
      setItemAberto(null);
      limparSelecao();
      return;
    }
    setItemAberto(sku);
    limparSelecao();
  };

  const enderecarSku = (sku: string, posId: string) => {
    const resultado = definirCodigo(posId, sku);
    if (!resultado.ok) {
      toast.error(resultado.msg || "Não foi possível endereçar este SKU.");
      return;
    }
    const destino = posicoes.find((p) => p.id === posId);
    const endereco = destino
      ? " em Rua " + destino.estacao.replace(/^rua\s*/i, "") + " · Rack " + destino.rack + " · Linha " + destino.linha + " · Coluna " + destino.coluna
      : "";
    toast.success(sku + " endereçado" + endereco + ".");
    setItemAberto(null);
    limparSelecao();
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
      <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-border bg-card p-1.5 shadow-sm">
        <button onClick={() => setAbaAtiva("enderecamento")} className={cn("flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold transition-colors", abaAtiva === "enderecamento" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted")}>
          <MapPin className="size-4" /> Central de endereçamento <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px]">{itensParaEnderecar.length}</span>
        </button>
        <button onClick={() => setAbaAtiva("movimentacoes")} className={cn("flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold transition-colors", abaAtiva === "movimentacoes" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted")}>
          <ArrowUpRight className="size-4" /> Movimentações
        </button>
        <button onClick={() => setAbaAtiva("analise_saidas")} className={cn("flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold transition-colors", abaAtiva === "analise_saidas" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted")}>
          <ArrowDownRight className="size-4" /> Análise de saídas
        </button>
      </div>
      {abaAtiva === "analise_saidas" && (
      <section className="mt-4 rounded-xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h2 className="text-sm font-bold">Análise de saídas</h2><p className="text-xs text-muted-foreground">Ranking calculado pelas reduções registradas entre importações da Base Geral.</p></div>
          <Button variant="outline" size="sm" onClick={() => void buscarAnalise()} disabled={carregandoAnalise}>
            {carregandoAnalise ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Atualizar análise
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Produtos em estoque</p><p className="text-lg font-bold">{resumoAnalise.emEstoque.toLocaleString("pt-BR")}</p></div>
          <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Sem saídas</p><p className="text-lg font-bold">{resumoAnalise.semSaida.toLocaleString("pt-BR")}</p></div>
          <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Com saídas</p><p className="text-lg font-bold">{resumoAnalise.comSaida.toLocaleString("pt-BR")}</p></div>
          <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Sem histórico comparável</p><p className="text-lg font-bold">{resumoAnalise.semHistorico.toLocaleString("pt-BR")}</p></div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_2fr]">
          <label className="text-[10px] font-semibold text-muted-foreground">De<Input type="date" value={analiseDe} max={analiseAte} onChange={(e) => setAnaliseDe(e.target.value)} className="mt-1 h-9" /></label>
          <label className="text-[10px] font-semibold text-muted-foreground">Até<Input type="date" value={analiseAte} min={analiseDe} onChange={(e) => setAnaliseAte(e.target.value)} className="mt-1 h-9" /></label>
          <label className="text-[10px] font-semibold text-muted-foreground">Pesquisar produto<Input value={analiseTermo} onChange={(e) => { setAnaliseTermo(e.target.value); setLimiteAnalise(100); }} placeholder="SKU ou descrição" className="mt-1 h-9" /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {([["mais", "Mais saídas"], ["menos", "Menos saídas"], ["sem", "Sem saídas"], ["historico", "Sem histórico"]] as const).map(([id, titulo]) => (
            <button key={id} onClick={() => { setAbaAnalise(id); setLimiteAnalise(100); }} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors", abaAnalise === id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted")}>{titulo}</button>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">{carregandoAnalise ? "Calculando movimentações do período..." : `${produtosAnaliseVisiveis.length.toLocaleString("pt-BR")} produto(s) encontrados com estoque atual maior que zero`}</p>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground"><tr><th className="px-3 py-2">#</th><th className="px-3 py-2">SKU / Produto</th><th className="px-3 py-2 text-right">Estoque atual</th><th className="px-3 py-2 text-right">Reduções detectadas</th></tr></thead>
            <tbody>
              {produtosAnaliseVisiveis.slice(0, limiteAnalise).map((produto, indice) => (
                <tr key={produto.sku} className="border-t border-border">
                  <td className="px-3 py-2 text-muted-foreground">{(indice + 1).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-2"><p className="font-mono font-bold">{produto.sku}</p><p className="max-w-[360px] truncate text-[11px] text-muted-foreground">{produto.descricao || "Sem descrição"}</p><div className="mt-1 space-y-0.5">{produto.enderecos.length ? produto.enderecos.map((endereco) => <p key={endereco} className="flex items-start gap-1 text-[10px] font-medium text-primary"><MapPin className="mt-px size-3 shrink-0" /><span>{endereco}</span></p>) : <p className="text-[10px] text-muted-foreground">Sem endereço cadastrado</p>}</div></td>
                  <td className="px-3 py-2 text-right font-semibold">{produto.estoque.toLocaleString("pt-BR")}</td><td className="px-3 py-2 text-right font-bold">{produto.saidas.toLocaleString("pt-BR")}</td>
                </tr>
              ))}
              {!carregandoAnalise && produtosAnaliseVisiveis.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">{snapshotsAnalise.length < 2 ? "Não há snapshots suficientes para comparar este período. Importe a Base Geral em pelo menos duas datas para gerar o histórico." : "Nenhum produto corresponde a esta visualização e aos filtros."}</td></tr>}
            </tbody>
          </table>
        </div>
        {produtosAnaliseVisiveis.length > limiteAnalise && <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setLimiteAnalise((limite) => limite + 100)}>Carregar mais 100 produtos</Button>}
        <p className="mt-2 text-[10px] text-muted-foreground">As reduções são calculadas comparando snapshots completos consecutivos da Base Geral. SKUs sem comparação possível ficam em “Sem histórico”; ajustes e outras movimentações também podem gerar reduções. O estoque atual vem da última Base Geral confirmada.</p>
      </section>
      )}

      {abaAtiva === "movimentacoes" && (
      <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="SKUs com entrada" valor={kpis.skus} />
        <Kpi rotulo="Unidades adicionadas" valor={kpis.unidades} />
        <Kpi rotulo="Sem endereço oficial" valor={kpis.sem} />
        <Kpi rotulo="Com endereço oficial" valor={kpis.com} />
      </div>

      <section className="mt-4 rounded-xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Importações da Base Geral</h2>
            <p className="text-xs text-muted-foreground">Abra uma data para consultar todas as entradas e reduções registradas naquele dia.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void buscar()} disabled={carregando}>
            {carregando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Atualizar
          </Button>
        </div>
        {carregando ? (
          <p className="mt-3 text-sm text-muted-foreground">Carregando importações...</p>
        ) : gruposPorDia.length ? (
          <div className="mt-3 space-y-2">
            {gruposPorDia.map(({ dia, registros }) => {
              const aberto = diaAberto === dia;
              const movsDia = movimentosPorDia[dia];
              const entradas = movsDia?.filter((m) => m.tipo === "entrada").length ?? 0;
              const reducoes = movsDia?.filter((m) => m.tipo === "reducao").length ?? 0;
              return (
                <div key={dia} className="overflow-hidden rounded-lg border border-border">
                  <button onClick={() => void abrirDia(dia, registros)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted/50">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><CalendarDays className="size-5" /></span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold">{dia}</p>
                        <p className="text-[11px] text-muted-foreground">{registros.length} {registros.length === 1 ? "importação" : "importações"} da Base Geral</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {movsDia && <span className="hidden text-[10px] text-muted-foreground sm:inline">{entradas} entradas · {reducoes} reduções</span>}
                      <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", aberto && "rotate-180")} />
                    </div>
                  </button>
                  {aberto && (
                    <div className="border-t border-border bg-muted/20 p-3">
                      <div className="mb-3 space-y-1">
                        {registros.map((registro) => (
                          <div key={registro.id} className="flex flex-wrap justify-between gap-x-3 text-[10px] text-muted-foreground">
                            <span className="truncate">{registro.nome_arquivo}</span>
                            <span>{new Date(registro.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {registro.usuario_nome || "Usuário não identificado"}</span>
                          </div>
                        ))}
                      </div>
                      {carregandoDia && diaAberto === dia ? (
                        <p className="py-3 text-sm text-muted-foreground">Carregando entradas e reduções deste dia...</p>
                      ) : lista.length ? (
                        <div className="space-y-2">
                          {lista.map((m) => (
                            <div key={m.id} className="rounded-lg border border-border bg-card p-3">
                              <div className="flex items-start gap-3">
                                <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg", m.tipo === "entrada" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
                                  {m.tipo === "entrada" ? <ArrowUpRight className="size-5" /> : <ArrowDownRight className="size-5" />}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold">{m.sku} · {m.descricao || "Sem descrição"}</p>
                                  <p className="mt-0.5 text-xs text-muted-foreground">{m.tipo === "entrada" ? "Entrada" : "Redução"} de {m.quantidade.toLocaleString("pt-BR")} un · {m.quantidade_anterior.toLocaleString("pt-BR")} → {m.quantidade_atual.toLocaleString("pt-BR")}</p>
                                  <p className="mt-0.5 text-[11px] text-muted-foreground">{m.nome_arquivo}</p>
                                </div>
                                <span className={cn("shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase", skusOficiais.has(m.sku) ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>{skusOficiais.has(m.sku) ? "Endereçado" : "Sem endereço"}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="py-3 text-xs text-muted-foreground">Nenhuma entrada ou redução registrada nesta data.</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma importação da Base Geral registrada ainda.</p>
        )}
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


      </>)}

      {abaAtiva === "enderecamento" && (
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
                            <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Defina o endereço de destino</p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                              <label className="block min-w-0">
                                <span className="mb-1 block text-[10px] font-semibold text-muted-foreground">1. Rua</span>
                                <select value={ruaSelecionada} onChange={(e) => { setRuaSelecionada(e.target.value); setRackSelecionado(""); setLinhaSelecionada(""); setColunaSelecionada(""); }} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
                                  <option value="">Selecione a rua</option>
                                  {ruasDisponiveis.map((rua) => <option key={rua} value={rua}>{/^rua\s*/i.test(rua) ? rua : "Rua " + rua}</option>)}
                                </select>
                              </label>
                              <label className="block min-w-0">
                                <span className="mb-1 block text-[10px] font-semibold text-muted-foreground">2. Rack</span>
                                <select value={rackSelecionado} disabled={!ruaSelecionada} onChange={(e) => { setRackSelecionado(e.target.value); setLinhaSelecionada(""); setColunaSelecionada(""); }} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50">
                                  <option value="">Selecione o rack</option>
                                  {racksDisponiveis.map((rack) => <option key={rack} value={rack}>Rack {rack}</option>)}
                                </select>
                              </label>
                              <label className="block min-w-0">
                                <span className="mb-1 block text-[10px] font-semibold text-muted-foreground">3. Linha</span>
                                <select value={linhaSelecionada} disabled={!rackSelecionado} onChange={(e) => { setLinhaSelecionada(e.target.value); setColunaSelecionada(""); }} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50">
                                  <option value="">Selecione a linha</option>
                                  {linhasDisponiveis.map((linha) => <option key={linha} value={linha}>Linha {linha}</option>)}
                                </select>
                              </label>
                              <label className="block min-w-0">
                                <span className="mb-1 block text-[10px] font-semibold text-muted-foreground">4. Coluna</span>
                                <select value={colunaSelecionada} disabled={!linhaSelecionada} onChange={(e) => setColunaSelecionada(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50">
                                  <option value="">Selecione a coluna</option>
                                  {colunasDisponiveis.map((coluna) => <option key={coluna} value={coluna}>Coluna {coluna}</option>)}
                                </select>
                              </label>
                            </div>
                            {posicaoSelecionada && (
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 p-3">
                                <div className="min-w-0">
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Endereço selecionado</p>
                                  <p className="mt-0.5 text-sm font-bold">Rua {posicaoSelecionada.estacao.replace(/^rua\s*/i, "")} · Rack {posicaoSelecionada.rack} · Linha {posicaoSelecionada.linha} · Coluna {posicaoSelecionada.coluna}</p>
                                  <p className="text-[10px] text-muted-foreground">{skusDaPosicao(posicaoSelecionada.codigo).length}/6 SKUs nesta posição</p>
                                </div>
                                <Button size="sm" className="h-9" onClick={() => enderecarSku(item.sku, posicaoSelecionada.id)}>Confirmar endereço</Button>
                              </div>
                            )}
                            {!posicoes.length && <p className="mt-3 text-xs text-muted-foreground">A estrutura de endereçamento ainda não foi carregada.</p>}
                            {ruaSelecionada && !racksDisponiveis.length && <p className="mt-3 text-xs text-muted-foreground">Não há racks com posições disponíveis nesta rua.</p>}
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
