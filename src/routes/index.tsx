import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ouvirRacksDinamicosCloud } from "@/lib/enderecamento-dinamico-cloud";
import { statusPosicao } from "@/lib/enderecamento-dinamico";
import {
  Download,
  FileSpreadsheet,
  Map as MapIcon,
  Pencil,
  History,
  Undo2,
  Share2,
  LayoutGrid,
  CheckCircle2,
  Package,
  Tag,
  Database,
  TriangleAlert,
  CalendarClock,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { historicoImportacoes, type RegistroImportacao } from "@/lib/materiais";
import { indicadoresPorRua, indicadoresPosicoes, indicadoresProdutos } from "@/lib/indicadores";
import { listarLayouts } from "@/lib/layout-interno";
import { carregarCaixas, resumoCaixas } from "@/lib/caixas";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { painel?: string } =>
    search["painel"] == null ? {} : { painel: String(search["painel"]) },
  beforeLoad: ({ search }) => {
    if (search.painel !== "1") throw redirect({ to: "/pesquisa" });
  },
  head: () => ({
    meta: [
      { title: "Painel — VD ROCCO | Endereçamento de estoque" },
      {
        name: "description",
        content:
          "Painel com indicadores reais de endereçamento: posições totais, ocupadas, livres, percentual por rua e alertas operacionais do estoque.",
      },
      { property: "og:title", content: "VD ROCCO — Painel de endereçamento" },
      {
        property: "og:description",
        content: "Indicadores reais de ocupação por rua, alertas e exportação da planilha original.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Painel,
});

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const fmt = (n: number) => n.toLocaleString("pt-BR");
const fmtPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;

function Painel() {
  const navigate = useNavigate();
  const perfil = useAuth((s) => s.perfil);
  const {
    pronto,
    carregar,
    base,
    posicoes,
    produtos,
    materiais,
    alteracoes,
    config,
    setConfig,
    desfazer,
    exportar,
    sincronizando,
    pendentes,
    ultimaSync,
    sincronizarDaNuvem,
    recarregarMateriais,
  } = useApp();
  const [exportando, setExportando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [arquivo, setArquivo] = useState<{ nome: string; url: string } | null>(null);
  const [importacoes, setImportacoes] = useState<RegistroImportacao[]>([]);
  /** SKUs endereçados fora da Linha de Separação (Porta-Palete e Layout Interno). */
  const [outrosEnderecados, setOutrosEnderecados] = useState<string[]>([]);
  /** Resumo das Caixas Fechadas (planilha online): ocupação e validade. */
  const [caixas, setCaixas] = useState({ total: 0, ocupados: 0, vencidos: 0, criticos: 0, atencao: 0 });
  /** Posições do Endereçamento Dinâmico — contadas à parte do oficial. */
  const [dinamico, setDinamico] = useState({ total: 0, livres: 0, ocupadas: 0, cheias: 0 });

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void historicoImportacoes().then(setImportacoes);
  }, []);

  useEffect(() =>
    ouvirRacksDinamicosCloud((racks) => {
      let livres = 0, ocupadas = 0, cheias = 0;
      for (const rack of racks)
        for (const posicao of rack.posicoes) {
          const estado = statusPosicao(posicao);
          if (estado === "cheia") cheias += 1;
          else if (estado === "ocupada") ocupadas += 1;
          else livres += 1;
        }
      setDinamico({ total: livres + ocupadas + cheias, livres, ocupadas, cheias });
    }), []);

  // Subposições e caixas fechadas contam como endereçamento real.
  useEffect(() => {
    void Promise.all([
      listarLayouts().catch(() => []),
      carregarCaixas().catch(() => []),
    ]).then(([layouts, cx]) => {
      setCaixas(resumoCaixas(cx));
      setOutrosEnderecados([
        ...layouts.flatMap((l) => l.subposicoes.map((s) => s.sku)),
        ...cx.map((e) => e.sku).filter(Boolean),
      ]);
    });
  }, [ultimaSync]);

  const s = useMemo(() => {
    // Regra fundamental: cadastro ≠ estoque. Estoque vem só da Base Geral de Produtos.
    const pos = indicadoresPosicoes(posicoes);
    const prod = indicadoresProdutos(materiais, posicoes, produtos, outrosEnderecados);
    const porRua = indicadoresPorRua(posicoes, materiais).map((r) => ({ ...r, perc: r.percOcupadas }));
    return { ...pos, ...prod, porRua };
  }, [posicoes, produtos, materiais, outrosEnderecados]);

  const alertas = useMemo(() => {
    const out: { tom: "erro" | "atencao" | "info"; titulo: string; detalhe: string }[] = [];
    // Somente produtos COM estoque geram pendência de endereçamento.
    if (s.emEstoqueSemEndereco > 0)
      out.push({
        tom: "erro",
        titulo: `${fmt(s.emEstoqueSemEndereco)} produtos em estoque sem endereço.`,
        detalhe: `${fmtPct(pct(s.emEstoqueSemEndereco, Math.max(s.emEstoque, 1)))} dos produtos com estoque`,
      });
    const fraca = [...s.porRua].sort((a, b) => a.perc - b.perc)[0];
    if (fraca && fraca.perc < 50)
      out.push({
        tom: "atencao",
        titulo: `${fraca.rua} com baixo índice de endereçamento.`,
        detalhe: `${fmtPct(fraca.perc)} de ocupação`,
      });
    if (s.livres > 0)
      out.push({ tom: "info", titulo: `${fmt(s.livres)} posições livres.`, detalhe: "Disponíveis para endereçamento" });
    if (pendentes > 0)
      out.push({
        tom: "atencao",
        titulo: `${pendentes} alteração(ões) aguardando envio.`,
        detalhe: "Serão sincronizadas quando a conexão voltar",
      });
    if (caixas.vencidos > 0)
      out.push({
        tom: "erro",
        titulo: `${fmt(caixas.vencidos)} caixa(s) fechada(s) com validade vencida.`,
        detalhe: "Confira em Caixas Fechadas → controle de validade",
      });
    if (caixas.criticos > 0)
      out.push({
        tom: "atencao",
        titulo: `${fmt(caixas.criticos)} caixa(s) vencem em até 3 meses.`,
        detalhe: "Priorize a saída desses produtos",
      });
    const erroImport = importacoes.find((i) => i.erros > 0);
    if (erroImport)
      out.push({
        tom: "erro",
        titulo: `Importação com ${erroImport.erros} erro(s).`,
        detalhe: erroImport.nome_arquivo,
      });
    return out;
  }, [s, pendentes, importacoes, caixas]);

  const donut = [
    { nome: "Ocupadas", valor: s.ocupadas, cor: "var(--color-success)" },
    { nome: "Livres", valor: s.livres, cor: "var(--color-primary)" },
    { nome: "Em estoque sem endereço", valor: s.emEstoqueSemEndereco, cor: "var(--color-destructive)" },
  ].filter((d) => d.valor > 0);

  const onExportar = async () => {
    setExportando(true);
    try {
      const r = await exportar();
      if (!r) toast.error("Nenhuma planilha base encontrada no banco central.");
      else {
        setArquivo(r);
        toast.success("Planilha exportada com sucesso");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setExportando(false);
    }
  };

  const compartilhar = async () => {
    if (!arquivo) return;
    const blob = await fetch(arquivo.url).then((r) => r.blob());
    const file = new File([blob], arquivo.nome, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: arquivo.nome });
    else window.open(arquivo.url, "_blank");
  };

  const primeiroNome = (perfil?.nome || perfil?.email || "").split(/[\s@]/)[0];

  return (
    <AppShell title="Painel">

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Olá{primeiroNome ? `, ${primeiroNome}` : ""}!
          </h2>
          <p className="text-sm text-muted-foreground">Resumo do seu estoque e endereçamento.</p>
        </div>
        <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={atualizando || sincronizando}
          onClick={async () => {
            setAtualizando(true);
            try {
              await Promise.all([sincronizarDaNuvem(), recarregarMateriais()]);
              toast.success("Indicadores atualizados com o banco central");
            } finally {
              setAtualizando(false);
            }
          }}
        >
          {atualizando ? "Atualizando…" : "Atualizar dados"}
        </Button>
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span
            className={
              pendentes > 0
                ? "size-1.5 rounded-full bg-warning"
                : ultimaSync
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-muted-foreground/50"
            }
          />
          {sincronizando
            ? "Sincronizando com o banco central…"
            : pendentes > 0
              ? `${pendentes} alteração(ões) aguardando envio`
              : ultimaSync
                ? "Sincronizado com o banco central"
                : "Somente neste dispositivo"}
        </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi icone={Database} tom="primary" valor={s.cadastrados} rotulo="Produtos Cadastrados" nota="Base geral de produtos" />
        <Kpi
          icone={Package}
          tom="success"
          valor={s.emEstoque}
          rotulo="Produtos em Estoque"
          nota="Quantidade maior que zero"
        />
        <Kpi
          icone={Tag}
          tom="accent"
          valor={s.semEstoque}
          rotulo="Produtos sem Estoque"
          nota="Não geram pendência"
        />
        <Kpi
          icone={CheckCircle2}
          tom="success"
          valor={s.emEstoqueEnderecados}
          rotulo="Em Estoque Endereçados"
          nota={`${fmtPct(s.percEnderecamento)} dos produtos com estoque`}
          progresso={s.percEnderecamento}
        />
        <Kpi
          icone={TriangleAlert}
          tom="destructive"
          valor={s.emEstoqueSemEndereco}
          rotulo="Em Estoque sem Endereço"
          nota="Pendência real de endereçamento"
        />
        <Kpi icone={LayoutGrid} tom="primary" valor={s.totais} rotulo="Posições Totais" nota="Todas as ruas" />
        <Kpi
          icone={CheckCircle2}
          tom="success"
          valor={s.ocupadas}
          rotulo="Posições Ocupadas"
          nota={`${fmtPct(pct(s.ocupadas, s.totais))} do total`}
        />
        <Kpi
          icone={LayoutGrid}
          tom="warning"
          valor={s.livres}
          rotulo="Posições Livres"
          nota={`${fmtPct(pct(s.livres, s.totais))} do total${s.cheias ? ` • ${fmt(s.cheias)} cheias` : ""}`}
        />
        <Kpi
          icone={LayoutGrid}
          tom="success"
          valor={dinamico.livres}
          rotulo="Livres no Dinâmico"
          nota={`${fmt(dinamico.ocupadas)} ocupadas • ${fmt(dinamico.cheias)} cheias`}
        />
        <Kpi
          icone={Package}
          tom="primary"
          valor={caixas.ocupados}
          rotulo="Caixas Fechadas Ocupadas"
          nota={`${fmt(caixas.total)} espaços na planilha online`}
        />
        <Kpi
          icone={CalendarClock}
          tom="destructive"
          valor={caixas.vencidos + caixas.criticos}
          rotulo="Validade Crítica"
          nota={`${fmt(caixas.vencidos)} vencidas • ${fmt(caixas.criticos)} em até 3 meses`}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Painelzinho titulo="Percentual de Endereçamento por Rua" className="xl:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
                  <th className="pb-2 font-medium">Rua</th>
                  <th className="pb-2 text-right font-medium">Ocupadas</th>
                  <th className="pb-2 text-right font-medium">Livres</th>
                  <th className="pb-2 text-right font-medium">Total</th>
                  <th className="pb-2 pl-4 font-medium">% Endereçado</th>
                </tr>
              </thead>
              <tbody>
                {s.porRua.map((r) => (
                  <tr key={r.rua} className="border-t border-border/70">
                    <td className="py-2 font-medium">{r.rua}</td>
                    <td className="py-2 text-right font-mono">{fmt(r.ocupadas)}</td>
                    <td className="py-2 text-right font-mono">{fmt(r.livres)}</td>
                    <td className="py-2 text-right font-mono">{fmt(r.total)}</td>
                    <td className="py-2 pl-4">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${r.perc}%` }} />
                        </div>
                        <span className="w-14 shrink-0 text-right font-mono text-xs">{fmtPct(r.perc)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-border bg-muted/40 font-semibold">
                  <td className="py-2">Total Geral</td>
                  <td className="py-2 text-right font-mono">{fmt(s.ocupadas)}</td>
                  <td className="py-2 text-right font-mono">{fmt(s.livres)}</td>
                  <td className="py-2 text-right font-mono">{fmt(s.totais)}</td>
                  <td className="py-2 pl-4 text-primary">{fmtPct(pct(s.ocupadas, s.totais))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Painelzinho>

        <Painelzinho titulo="Distribuição por Status">
          {donut.length ? (
            <div className="flex items-center gap-4">
              <div className="h-40 w-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={donut} dataKey="valor" nameKey="nome" innerRadius={38} outerRadius={62} strokeWidth={0}>
                      {donut.map((d) => (
                        <Cell key={d.nome} fill={d.cor} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => fmt(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 text-sm">
                {donut.map((d) => (
                  <li key={d.nome}>
                    <span className="flex items-center gap-2 font-medium">
                      <span className="size-2 rounded-full" style={{ background: d.cor }} />
                      {d.nome}
                    </span>
                    <span className="pl-4 font-mono text-xs text-muted-foreground">{fmt(d.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Sem dados suficientes ainda.</p>
          )}
        </Painelzinho>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Painelzinho titulo="Alertas" className="xl:col-span-2">
          {alertas.length ? (
            <ul className="space-y-2">
              {alertas.map((a) => (
                <li key={a.titulo} className="flex items-start gap-3 rounded-lg border border-border/70 p-2.5">
                  <span
                    className={
                      a.tom === "erro"
                        ? "mt-0.5 text-destructive"
                        : a.tom === "atencao"
                          ? "mt-0.5 text-warning"
                          : "mt-0.5 text-primary"
                    }
                  >
                    {a.tom === "info" ? <Info className="size-4" /> : <TriangleAlert className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <p className="text-sm font-medium">{a.titulo}</p>
                    <p className="truncate text-xs text-muted-foreground">{a.detalhe}</p>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum alerta no momento.</p>
          )}
        </Painelzinho>

        <Painelzinho titulo="Importações Recentes">
          {importacoes.length ? (
            <ul className="space-y-2">
              {importacoes.slice(0, 4).map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5">
                  <span className="min-w-0">
                    <p className="truncate text-sm font-medium">{i.nome_arquivo}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(i.created_at).toLocaleString("pt-BR")}
                    </p>
                  </span>
                  <span
                    className={
                      i.erros > 0
                        ? "rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive"
                        : "rounded-full bg-success/10 px-2 py-0.5 text-[11px] text-success"
                    }
                  >
                    {i.erros > 0 ? "Com erros" : "Sucesso"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma importação registrada.</p>
          )}
        </Painelzinho>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Painelzinho titulo="Operação">
          <div className="grid gap-2">
            <Button className="h-12 justify-start" onClick={() => navigate({ to: "/mapa" })}>
              <MapIcon className="size-5" /> Mapa
            </Button>
            <Button
              variant="secondary"
              className="h-12 justify-start"
              onClick={() => navigate({ to: "/mapa", search: { modo: "edicao" } })}
            >
              <Pencil className="size-5" /> Edição / Bipagem
            </Button>
            <Button variant="secondary" className="h-12 justify-start" onClick={() => navigate({ to: "/historico" })}>
              <History className="size-5" /> Histórico
            </Button>
          </div>
        </Painelzinho>

        <Painelzinho titulo="Planilha base (estrutura oficial)">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-muted-foreground">
              {base ? base.nomeArquivoOriginal : "Nenhuma planilha confirmada"}
            </p>
            <Button variant="outline" size="sm" onClick={() => navigate({ to: "/importacoes" })}>
              <FileSpreadsheet className="size-4" /> {base ? "Trocar" : "Importar"}
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            A troca da planilha passa pela pré-visualização da nova estrutura (ruas, racks e posições) antes de ser
            confirmada.
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            A planilha original fica guardada no banco central: qualquer dispositivo autorizado exporta preservando a
            formatação.
          </p>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-sm">
              <span className="font-semibold">{alteracoes.length}</span> alterações pendentes
            </p>
            <Button variant="ghost" size="sm" disabled={!alteracoes.length} onClick={desfazer}>
              <Undo2 className="size-4" /> Desfazer
            </Button>
          </div>
          <Button className="mt-2 h-12 w-full" disabled={exportando} onClick={() => void onExportar()}>
            <Download className="size-5" /> Exportar Excel
          </Button>
          {arquivo && (
            <div className="mt-3 rounded-lg border border-success/40 bg-success/10 p-3">
              <p className="text-sm font-medium">Última exportação</p>
              <p className="truncate text-[11px] text-muted-foreground">{arquivo.nome}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <a href={arquivo.url} download={arquivo.nome}>
                    Baixar
                  </a>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void compartilhar()}>
                  <Share2 className="size-4" /> Compartilhar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setArquivo(null)}>
                  Fechar
                </Button>
              </div>
            </div>
          )}
        </Painelzinho>

        <Painelzinho titulo="Configurações rápidas">
          <div className="flex items-start justify-between gap-3">
            <div className="pr-3">
              <p className="text-sm font-medium">Aceitar códigos fora da base</p>
              <p className="text-[11px] text-muted-foreground">
                Desligado: só é possível endereçar códigos existentes na base.
              </p>
            </div>
            <Switch
              checked={config.permitirCodigosNovos}
              onCheckedChange={(v) => setConfig({ permitirCodigosNovos: v })}
            />
          </div>
        </Painelzinho>
      </div>
    </AppShell>
  );
}

function Painelzinho({
  titulo,
  className,
  children,
}: {
  titulo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className ?? ""}`}>
      <h3 className="mb-3 text-sm font-semibold tracking-tight">{titulo}</h3>
      {children}
    </section>
  );
}

const tons = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
  accent: "bg-accent text-accent-foreground",
} as const;

function Kpi({
  icone: Icone,
  tom,
  valor,
  rotulo,
  nota,
  progresso,
}: {
  icone: React.ComponentType<{ className?: string }>;
  tom: keyof typeof tons;
  valor: number;
  rotulo: string;
  nota: string;
  progresso?: number;
}) {
  return (
    <div className="group rounded-xl border border-border/80 bg-card p-3 shadow-[0_1px_3px_rgba(15,35,65,0.04)] transition-[border-color,box-shadow] duration-150 hover:border-primary/25 hover:shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tons[tom]}`}>
          <Icone className="size-4" />
        </span>
      </div>
      <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-foreground">{fmt(valor)}</p>
      <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-muted-foreground">{nota}</p>
      {progresso !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Percentual de endereçamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, progresso))}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${Math.max(0, Math.min(100, progresso))}%` }} />
        </div>
      )}
    </div>
  );
}
