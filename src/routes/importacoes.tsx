import { skusDaPosicao } from "@/lib/sku";
import { analisarUnidadesPorCaixa, confirmarUnidadesPorCaixa, type PreviaUnidadesPorCaixa } from "@/lib/unidades-caixa";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Database, FileSpreadsheet, Map as MapIcon, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SgiSync } from "@/components/SgiSync";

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
} from "@/components/ui/alert-dialog";
import { useApp } from "@/lib/store";
import {
  analisarBaseGeral,
  confirmarImportacao,
  historicoImportacoes,
  type PreviaImportacao,
  type RegistroImportacao,
} from "@/lib/materiais";
import { analisarEstrutura, type PreviaEstrutura } from "@/lib/estrutura";
import { registrarMovimentacoes } from "@/lib/movimentacao";
import { NOME_FONTE, type FonteId } from "@/lib/fontes";
import {
  analisarPlanilhaCaixas,
  baixarBackupCaixas,
  importarBancoCaixas,
  restaurarBackupCaixas,
  resumoBancoCaixas,
  type PreviaCaixas,
  type PrioridadeEnderecoCaixas,
  type ResumoBancoCaixas,
} from "@/lib/caixas-import";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/importacoes")({
  head: () => ({
    meta: [
      { title: "Importação de Dados — VD ROCCO" },
      {
        name: "description",
        content:
          "Administre as planilhas do VD ROCCO — Base Geral e Endereçamento — em uma única tela, com importar e apagar por fonte.",
      },
      { property: "og:title", content: "Importação de Dados — VD ROCCO" },
      {
        property: "og:description",
        content: "Base Geral e Endereçamento em uma única aba de importação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Importacoes,
});

const dataBr = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR") : "—");

function Importacoes() {
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const materiais = useApp((s) => s.materiais);
  const posicoes = useApp((s) => s.posicoes);
  const fontes = useApp((s) => s.fontes);
  const recarregarFontes = useApp((s) => s.recarregarFontes);
  const recarregarMateriais = useApp((s) => s.recarregarMateriais);
  const aplicarEstrutura = useApp((s) => s.aplicarEstrutura);
  const apagarPlanilha = useApp((s) => s.apagarPlanilha);

  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [estrutura, setEstrutura] = useState<PreviaEstrutura | null>(null);
  const [gravando, setGravando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [passo, setPasso] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState<FonteId | null>(null);
  const [historico, setHistorico] = useState<RegistroImportacao[]>([]);

  const [previaCaixas, setPreviaCaixas] = useState<PreviaCaixas | null>(null);
  const [previaUnidades, setPreviaUnidades] = useState<PreviaUnidadesPorCaixa | null>(null);
  const [unidadesOcupado, setUnidadesOcupado] = useState(false);
  const inputUnidades = useRef<HTMLInputElement>(null);
  const [prioridadeCaixas, setPrioridadeCaixas] = useState<PrioridadeEnderecoCaixas | null>(null);
  const [bancoCaixas, setBancoCaixas] = useState<ResumoBancoCaixas | null>(null);
  const [caixasOcupado, setCaixasOcupado] = useState("");

  const inputBase = useRef<HTMLInputElement>(null);
  const inputEstrutura = useRef<HTMLInputElement>(null);
  const inputCaixas = useRef<HTMLInputElement>(null);
  const inputBackup = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void resumoBancoCaixas().then(setBancoCaixas).catch(() => setBancoCaixas(null));
  }, []);

  const lerCaixas = async (file: File) => {
    setCaixasOcupado("Lendo a planilha…");
    try {
      const buffer = await file.arrayBuffer();
      setPreviaCaixas(await analisarPlanilhaCaixas(buffer, file.name));
      setPrioridadeCaixas(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha de caixas");
    } finally {
      setCaixasOcupado("");
    }
  };

  const escolherPrioridadeCaixas = async (prioridade: PrioridadeEnderecoCaixas) => {
    if (!previaCaixas || caixasOcupado) return;
    setCaixasOcupado("Conferindo endereçamento…");
    try {
      const recalculada = await analisarPlanilhaCaixas(
        previaCaixas.buffer,
        previaCaixas.nomeArquivo,
        prioridade,
      );
      setPreviaCaixas(recalculada);
      setPrioridadeCaixas(prioridade);
    } catch (e) {
      setPrioridadeCaixas(null);
      toast.error(e instanceof Error ? e.message : "Não foi possível conciliar os endereços");
    } finally {
      setCaixasOcupado("");
    }
  };

  const confirmarCaixas = async () => {
    if (!previaCaixas || !prioridadeCaixas || previaCaixas.prioridade !== prioridadeCaixas) return;
    setCaixasOcupado("Gravando…");
    try {
      const total = await importarBancoCaixas(previaCaixas, (f, t) =>
        setCaixasOcupado(`Gravando… ${Math.round((f / t) * 100)}%`),
      );
      setPreviaCaixas(null);
      setPrioridadeCaixas(null);
      setBancoCaixas(await resumoBancoCaixas());
      await recarregarFontes();
      toast.success(`${total.toLocaleString("pt-BR")} registros importados e modelo salvo na nuvem`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao importar o banco de caixas");
    } finally {
      setCaixasOcupado("");
    }
  };

  const fazerBackup = async () => {
    setCaixasOcupado("Gerando backup…");
    try {
      const total = await baixarBackupCaixas();
      toast.success(`Backup com ${total.toLocaleString("pt-BR")} registros`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar o backup");
    } finally {
      setCaixasOcupado("");
    }
  };

  const restaurar = async (file: File) => {
    setCaixasOcupado("Restaurando…");
    try {
      const total = await restaurarBackupCaixas(await file.text());
      setBancoCaixas(await resumoBancoCaixas());
      toast.success(`${total.toLocaleString("pt-BR")} registros restaurados`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao restaurar o backup");
    } finally {
      setCaixasOcupado("");
    }
  };

  useEffect(() => {
    void historicoImportacoes().then(setHistorico);
    void recarregarFontes();
  }, [recarregarFontes]);

  const cards = useMemo(
    () =>
      [
        {
          id: "base_geral" as FonteId,
          icone: Database,
          cor: "text-[oklch(0.56_0.16_253)]",
          descricao: "SKU, descrição e estoque dos produtos.",
          resumo: `${materiais.length.toLocaleString("pt-BR")} produto(s) ativos`,
          abrir: () => inputBase.current?.click(),
        },
        {
          id: "enderecamento" as FonteId,
          icone: MapIcon,
          cor: "text-[oklch(0.58_0.13_155)]",
          descricao: "Ruas, Racks, Linhas, Colunas, Posições e SKUs endereçados.",
          resumo: `${posicoes.length.toLocaleString("pt-BR")} posição(ões) ativas`,
          abrir: () => inputEstrutura.current?.click(),
        },
      ] as const,
    [materiais.length, posicoes.length],
  );

  const lerUnidades = async (file: File) => {
    try { setPreviaUnidades(analisarUnidadesPorCaixa(await file.arrayBuffer(), file.name)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha de unidades por caixa"); }
  };

  const confirmarUnidades = async () => {
    if (!previaUnidades || !previaUnidades.validos.length) return;
    setUnidadesOcupado(true);
    try {
      const total = await confirmarUnidadesPorCaixa(previaUnidades);
      await recarregarMateriais();
      setPreviaUnidades(null);
      toast.success(`${total.toLocaleString("pt-BR")} produtos atualizados com unidades por caixa`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gravar unidades por caixa"); }
    finally { setUnidadesOcupado(false); }
  };

  const lerBase = async (file: File) => {
    try {
      const skus = new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo)));
      setPrevia(analisarBaseGeral(await file.arrayBuffer(), file.name, materiais, skus));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha");
    }
  };

  const lerEstrutura = async (file: File) => {
    try {
      setEstrutura(analisarEstrutura(await file.arrayBuffer(), file.name, posicoes));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha de endereçamento");
    }
  };

  const confirmarBase = async () => {
    if (!previa) return;
    setGravando(true);
    try {
      const importacaoId = await confirmarImportacao(previa, (f, t) => setProgresso(Math.round((f / t) * 100)));
      try {
        const movs = await registrarMovimentacoes(previa, importacaoId);
        if (movs) toast.success(`${movs} movimentação(ões) registrada(s)`);
      } catch (e) {
        toast.warning(e instanceof Error ? e.message : "Movimentações não registradas");
      }
      await recarregarMateriais();
      await recarregarFontes();
      setHistorico(await historicoImportacoes());
      setPrevia(null);
      toast.success("Base Geral importada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gravar a Base Geral");
    } finally {
      setGravando(false);
      setProgresso(0);
    }
  };

  const confirmarEstruturaNova = async () => {
    if (!estrutura) return;
    setAplicando(true);
    try {
      await aplicarEstrutura(estrutura, setPasso);
      await recarregarFontes();
      setEstrutura(null);
      setHistorico(await historicoImportacoes());
      toast.success("Endereçamento importado — o mapa agora reflete esta planilha");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao aplicar a nova estrutura");
    } finally {
      setAplicando(false);
      setPasso("");
    }
  };

  const apagar = async () => {
    const id = confirmarApagar;
    if (!id) return;
    setConfirmarApagar(null);
    setAplicando(true);
    try {
      await apagarPlanilha(id);
      if (id === "base_geral") setPrevia(null);
      if (id === "enderecamento") setEstrutura(null);
      toast.success(`${NOME_FONTE[id]} apagado. Só volta com uma nova importação.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao apagar a planilha");
    } finally {
      setAplicando(false);
    }
  };

  return (
    <AppShell title="Importação de Dados">
      <p className="text-sm text-muted-foreground">
        As planilhas do sistema ficam nesta única tela. A planilha marcada como <b>ATIVA</b> é a
        única fonte de dados. Ao apagar, os dados saem da operação e só voltam com uma nova
        importação.
      </p>

      <input
        ref={inputBase}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void lerBase(f);
          e.target.value = "";
        }}
      />
      <input
        ref={inputEstrutura}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void lerEstrutura(f);
          e.target.value = "";
        }}
      />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {cards.map((c) => {
          const f = fontes[c.id];
          const Icon = c.icone;
          return (
            <section
              key={c.id}
              className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <span className={cn("flex size-10 items-center justify-center rounded-xl bg-muted", c.cor)}>
                  <Icon className="size-5" />
                </span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide uppercase",
                    f.ativa ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                  )}
                >
                  {f.ativa ? "Ativa" : "Não importada"}
                </span>
              </div>
              <h2 className="mt-3 text-base font-semibold tracking-tight uppercase">
                {NOME_FONTE[c.id]}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">{c.descricao}</p>

              <dl className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Arquivo</dt>
                  <dd className="truncate font-medium">{f.nomeArquivo || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Última importação</dt>
                  <dd className="font-medium">{dataBr(f.importadoEm)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Situação</dt>
                  <dd className="font-medium">{f.ativa ? c.resumo : "Sem dados"}</dd>
                </div>
              </dl>

              {f.ativa && Object.keys(f.resumo).length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1">
                  {Object.entries(f.resumo).map(([k, v]) => (
                    <li
                      key={k}
                      className="rounded-md bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {k}: <b className="text-foreground">{String(v)}</b>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 flex gap-2 pt-2">
                <Button className="flex-1" onClick={c.abrir} disabled={aplicando || gravando}>
                  <Upload className="size-4" /> Importar
                </Button>
                <Button
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  disabled={!f.ativa || aplicando || gravando}
                  onClick={() => setConfirmarApagar(c.id)}
                >
                  <Trash2 className="size-4" /> Apagar
                </Button>
              </div>
            </section>
          );
        })}
      </div>

      {estrutura && (
        <section className="mt-5 rounded-2xl border border-primary/50 bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="size-4" /> Endereçamento — {estrutura.nomeArquivo}
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
            <Item rotulo="Posições (total)" valor={estrutura.posicoes.length} />
            <Item rotulo="Criadas" valor={estrutura.criadas.length} />
            <Item rotulo="Removidas" valor={estrutura.removidas.length} />
            <Item rotulo="Mantidas" valor={estrutura.mantidas} />
            <Item rotulo="Ruas novas" valor={estrutura.ruasNovas.length} />
            <Item rotulo="Ruas removidas" valor={estrutura.ruasRemovidas.length} />
            <Item rotulo="Racks novos" valor={estrutura.racksNovos.length} />
            <Item rotulo="Racks removidos" valor={estrutura.racksRemovidos.length} />
          </dl>

          <table className="mt-3 w-full text-left text-xs">
            <thead className="text-[10px] text-muted-foreground uppercase">
              <tr>
                <th className="py-1">Rua</th>
                <th>Anteriores</th>
                <th>Novas</th>
                <th>Criadas</th>
                <th>Removidas</th>
              </tr>
            </thead>
            <tbody>
              {estrutura.porRua.map((r) => (
                <tr key={r.rua} className="border-t border-border">
                  <td className="py-1 font-medium">{r.rua}</td>
                  <td>{r.anteriores}</td>
                  <td>{r.novas}</td>
                  <td className="text-success">{r.criadas}</td>
                  <td className={r.removidas ? "text-destructive" : ""}>{r.removidas}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {estrutura.removidasComProduto.length > 0 && (
            <div className="mt-3 rounded-lg border border-destructive/50 bg-destructive/5 p-3">
              <p className="text-[11px] font-bold text-destructive uppercase">
                ⚠ Posições removidas com produtos: {estrutura.removidasComProduto.length}
              </p>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-[11px] text-muted-foreground">
                {estrutura.removidasComProduto.map((r) => (
                  <li key={r.id}>
                    {r.endereco} · SKU {r.sku}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {aplicando && <p className="mt-3 text-xs text-muted-foreground">{passo || "Aplicando…"}</p>}

          <div className="mt-4 flex gap-2">
            <Button variant="secondary" disabled={aplicando} onClick={() => setEstrutura(null)}>
              Cancelar
            </Button>
            <Button disabled={aplicando || !estrutura.posicoes.length} onClick={confirmarEstruturaNova}>
              Confirmar endereçamento
            </Button>
          </div>
        </section>
      )}

      {previa && (
        <section className="mt-5 rounded-2xl border border-primary/50 bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="size-4" /> Base Geral — {previa.nomeArquivo}
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
            <Item rotulo="Linhas encontradas" valor={previa.linhas} />
            <Item rotulo="Registros lidos" valor={previa.total} />
            <Item rotulo="Válidos" valor={previa.validos.length} />
            <Item rotulo="Novos" valor={previa.novos.length} />
            <Item rotulo="Alterados" valor={previa.alterados.length} />
            <Item rotulo="Removidos" valor={previa.removidos.length} />
            <Item rotulo="Erros" valor={previa.erros.length} />
            <Item rotulo="Sem endereço" valor={previa.semEndereco} />
          </dl>
          {previa.erros.length > 0 && (
            <ul className="mt-3 max-h-40 space-y-0.5 overflow-auto text-[11px] text-muted-foreground">
              {previa.erros.map((e, i) => (
                <li key={i}>
                  Linha {e.linha}: {e.motivo}
                </li>
              ))}
            </ul>
          )}
          {gravando && <p className="mt-3 text-xs text-muted-foreground">Gravando… {progresso}%</p>}
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" disabled={gravando} onClick={() => setPrevia(null)}>
              Cancelar
            </Button>
            <Button disabled={gravando || !previa.validos.length} onClick={confirmarBase}>
              Confirmar Base Geral
            </Button>
          </div>
        </section>
      )}

      <section className="mt-5 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight uppercase"><FileSpreadsheet className="size-4" /> Unidades por caixa</h3>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Importe a quantidade de unidades que vem dentro da caixa de cada produto. A planilha deve conter três colunas: código, descrição e quantidade por caixa. Códigos com 4 dígitos recebem automaticamente o zero à esquerda.</p>
          </div>
          <Button onClick={() => inputUnidades.current?.click()} disabled={unidadesOcupado}><Upload className="size-4" /> Selecionar planilha</Button>
        </div>
        <input ref={inputUnidades} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f=e.target.files?.[0]; if(f) void lerUnidades(f); e.target.value=""; }} />
        {previaUnidades && <div className="mt-4 rounded-xl border border-primary/40 p-3">
          <p className="text-sm font-semibold">{previaUnidades.nomeArquivo}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Item rotulo="Linhas lidas" valor={previaUnidades.total} /><Item rotulo="Válidos" valor={previaUnidades.validos.length} /><Item rotulo="Códigos ajustados" valor={previaUnidades.skusAjustados} /><Item rotulo="Erros" valor={previaUnidades.erros.length} />
          </dl>
          <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-border"><table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="p-2">SKU</th><th className="p-2">Descrição</th><th className="p-2 text-right">Unidades/caixa</th></tr></thead>
            <tbody>{previaUnidades.validos.slice(0,100).map(item=><tr key={item.sku} className="border-t border-border"><td className="p-2 font-mono font-semibold">{item.sku}</td><td className="p-2">{item.descricao || "—"}</td><td className="p-2 text-right font-mono font-semibold">{item.unidades}</td></tr>)}</tbody>
          </table>{previaUnidades.validos.length>100 && <p className="p-2 text-[11px] text-muted-foreground">Exibindo os primeiros 100 itens da prévia.</p>}</div>
          {previaUnidades.erros.length>0 && <ul className="mt-3 max-h-32 space-y-1 overflow-auto text-[11px] text-destructive">{previaUnidades.erros.map((erro,i)=><li key={i}>Linha {erro.linha}: {erro.motivo}</li>)}</ul>}
          <p className="mt-2 text-[11px] text-muted-foreground">A importação altera somente o campo Unidades por caixa. Estoque, descrição, endereços e caixas cadastradas permanecem intactos.</p>
          <div className="mt-3 flex gap-2"><Button variant="secondary" disabled={unidadesOcupado} onClick={()=>setPreviaUnidades(null)}>Cancelar</Button><Button disabled={unidadesOcupado || !previaUnidades.validos.length} onClick={()=>void confirmarUnidades()}>{unidadesOcupado ? "Gravando…" : "Confirmar importação"}</Button></div>
        </div>}
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight uppercase">
          <FileSpreadsheet className="size-4" /> Importar banco de Caixas Fechadas
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          A última planilha importada é a fonte oficial das Caixas Fechadas e substitui integralmente
          a anterior. O arquivo original é preservado para a exportação atualizada.
        </p>

        <input
          ref={inputCaixas}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void lerCaixas(f);
            e.target.value = "";
          }}
        />
        <input
          ref={inputBackup}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restaurar(f);
            e.target.value = "";
          }}
        />

        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs lg:grid-cols-3">
          <Texto rotulo="Registros no banco" valor={(bancoCaixas?.registros ?? 0).toLocaleString("pt-BR")} />
          <Texto rotulo="Última atualização" valor={dataBr(bancoCaixas?.ultimaImportacao ?? null)} />
          <Texto
            rotulo="Situação"
            valor={caixasOcupado || (bancoCaixas?.registros ? "Sincronizado" : "Sem dados")}
          />
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => inputCaixas.current?.click()} disabled={!!caixasOcupado}>
            <Upload className="size-4" /> Selecionar planilha
          </Button>
          <Button variant="outline" onClick={() => void fazerBackup()} disabled={!!caixasOcupado}>
            Fazer backup do banco
          </Button>
          <Button
            variant="outline"
            onClick={() => inputBackup.current?.click()}
            disabled={!!caixasOcupado}
          >
            Restaurar backup
          </Button>
        </div>

        {previaCaixas && (
          <div className="mt-4 rounded-xl border border-primary/50 p-3">
            <p className="text-sm font-medium">
              {previaCaixas.nomeArquivo} · aba {previaCaixas.aba}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Item rotulo="Registros" valor={previaCaixas.espacos.length} />
              <Item rotulo="Novos" valor={previaCaixas.novos} />
              <Item rotulo="Endereços mantidos/atualizados" valor={previaCaixas.atualizados} />
              <Item rotulo="Posições que saem da base" valor={previaCaixas.removidos} />
              <Item rotulo="Produtos fora do sistema (serão limpos)" valor={prioridadeCaixas === "sistema" ? previaCaixas.produtosDescartados : 0} />
            </dl>
            <div className="mt-4 rounded-lg border border-border p-3">
              <p className="text-sm font-semibold">Qual informação de endereço deve prevalecer?</p>
              <p className="mt-1 text-xs text-muted-foreground">
                A comparação é feita pelo SKU. Quando um SKU aparece mais de uma vez, as ocorrências
                são conciliadas na ordem em que aparecem.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <label className={cn("flex cursor-pointer gap-2 rounded-lg border p-3 text-sm", prioridadeCaixas === "sistema" ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="prioridade-caixas" checked={prioridadeCaixas === "sistema"} disabled={!!caixasOcupado} onChange={() => void escolherPrioridadeCaixas("sistema")} />
                  <span><b>Sistema prevalece</b><span className="mt-1 block text-xs text-muted-foreground">Mantém os endereços dos SKUs cadastrados no VD AMS. Produtos que aparecem na planilha, mas não existem mais no sistema, serão removidos da posição; produtos novos não serão adicionados.</span></span>
                </label>
                <label className={cn("flex cursor-pointer gap-2 rounded-lg border p-3 text-sm", prioridadeCaixas === "planilha" ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="prioridade-caixas" checked={prioridadeCaixas === "planilha"} disabled={!!caixasOcupado} onChange={() => void escolherPrioridadeCaixas("planilha")} />
                  <span><b>Planilha prevalece</b><span className="mt-1 block text-xs text-muted-foreground">Atualiza o endereço dos SKUs conforme a nova planilha.</span></span>
                </label>
              </div>
            </div>
            {previaCaixas.removidos > 0 && (
              <p className="mt-2 text-[11px] text-warning-foreground">
                Atenção: {previaCaixas.removidos} posição(ões) atuais não aparecem no novo arquivo. Confira antes de confirmar; elas não serão mantidas nesta importação.
              </p>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">
              A interface e a formatação da planilha selecionada serão preservadas na exportação.
              A validade, o status e o responsável continuam sendo lidos do arquivo importado.
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" disabled={!!caixasOcupado} onClick={() => { setPreviaCaixas(null); setPrioridadeCaixas(null); }}>
                Cancelar
              </Button>
              <Button disabled={!!caixasOcupado || !prioridadeCaixas || previaCaixas.prioridade !== prioridadeCaixas} onClick={() => void confirmarCaixas()}>
                Confirmar importação
              </Button>
            </div>
          </div>
        )}
      </section>

      <SgiSync />

      <section className="mt-6">

        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">
          Importações recentes (histórico — não alimenta o sistema)
        </h3>
        <ul className="mt-2 space-y-2">
          {historico.map((h) => (
            <li key={h.id} className="rounded-xl border border-border bg-card p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{h.nome_arquivo}</span>
                <span className="text-[11px] text-muted-foreground">
                  {new Date(h.created_at).toLocaleString("pt-BR")}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {h.tipo_base} · {h.validos} válidos · {h.novos} novos · {h.alteracoes} alterados ·{" "}
                {h.erros} erros
              </p>
            </li>
          ))}
          {!historico.length && (
            <li className="text-xs text-muted-foreground">Nenhuma importação ainda.</li>
          )}
        </ul>
      </section>

      <AlertDialog open={!!confirmarApagar} onOpenChange={(o) => !o && setConfirmarApagar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Apagar {confirmarApagar ? NOME_FONTE[confirmarApagar] : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Todos os dados fornecidos por esta planilha saem da operação — no banco central, neste
              aparelho e nos demais dispositivos. Nenhuma versão anterior será restaurada
              automaticamente. Só uma nova importação alimenta esta fonte novamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void apagar()}>Apagar definitivamente</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

function Item({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <dt className="text-[10px] text-muted-foreground uppercase">{rotulo}</dt>
      <dd className="font-mono text-base font-bold">{valor}</dd>
    </div>
  );
}

function Texto({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <dt className="text-[10px] text-muted-foreground uppercase">{rotulo}</dt>
      <dd className="truncate font-medium">{valor}</dd>
    </div>
  );
}
