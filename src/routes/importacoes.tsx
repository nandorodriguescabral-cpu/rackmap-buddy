import { skusDaPosicao } from "@/lib/sku";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Database, FileSpreadsheet, Layers, Map as MapIcon, Trash2, Upload } from "lucide-react";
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
import {
  analisarPortaPalete,
  carregarPortaPalete,
  confirmarImportacaoPP,
  type PosicaoPP,
  type PreviaPP,
} from "@/lib/portapalete";
import { NOME_FONTE, type FonteId } from "@/lib/fontes";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/importacoes")({
  head: () => ({
    meta: [
      { title: "Importação de Dados — VD ROCCO" },
      {
        name: "description",
        content:
          "Administre as três planilhas do VD ROCCO — Base Geral, Endereçamento e Porta-Palete — em uma única tela, com importar e apagar por fonte.",
      },
      { property: "og:title", content: "Importação de Dados — VD ROCCO" },
      {
        property: "og:description",
        content: "Base Geral, Endereçamento e Porta-Palete em uma única aba de importação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Importacoes,
});

const dataBr = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR") : "—");

function Importacoes() {
  const {
    pronto,
    carregar,
    materiais,
    posicoes,
    fontes,
    recarregarFontes,
    recarregarMateriais,
    aplicarEstrutura,
    apagarPlanilha,
  } = useApp();

  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [estrutura, setEstrutura] = useState<PreviaEstrutura | null>(null);
  const [previaPP, setPreviaPP] = useState<{ p: PreviaPP; buf: ArrayBuffer } | null>(null);
  const [pp, setPp] = useState<PosicaoPP[]>([]);
  const [gravando, setGravando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [passo, setPasso] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState<FonteId | null>(null);
  const [historico, setHistorico] = useState<RegistroImportacao[]>([]);

  const inputBase = useRef<HTMLInputElement>(null);
  const inputEstrutura = useRef<HTMLInputElement>(null);
  const inputPP = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void historicoImportacoes().then(setHistorico);
    void recarregarFontes();
    void carregarPortaPalete().then(setPp);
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
        {
          id: "porta_palete" as FonteId,
          icone: Layers,
          cor: "text-[oklch(0.68_0.13_75)]",
          descricao: "Estrutura do Porta-Palete, múltiplos SKUs e caixas.",
          resumo: `${pp.length.toLocaleString("pt-BR")} posição(ões) ativas`,
          abrir: () => inputPP.current?.click(),
        },
      ] as const,
    [materiais.length, posicoes.length, pp.length],
  );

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

  const lerPP = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      setPreviaPP({ p: analisarPortaPalete(buf, file.name, pp), buf });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Planilha do Porta-Palete inválida");
    }
  };

  const confirmarBase = async () => {
    if (!previa) return;
    setGravando(true);
    try {
      await confirmarImportacao(previa, (f, t) => setProgresso(Math.round((f / t) * 100)));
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

  const confirmarPP = async () => {
    if (!previaPP) return;
    setAplicando(true);
    try {
      await confirmarImportacaoPP(previaPP.p, previaPP.buf);
      setPp(await carregarPortaPalete());
      await recarregarFontes();
      setHistorico(await historicoImportacoes());
      setPreviaPP(null);
      toast.success("Porta-Palete importado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao importar o Porta-Palete");
    } finally {
      setAplicando(false);
    }
  };

  const apagar = async () => {
    const id = confirmarApagar;
    if (!id) return;
    setConfirmarApagar(null);
    setAplicando(true);
    try {
      await apagarPlanilha(id);
      if (id === "porta_palete") setPp([]);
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
        As três planilhas do sistema ficam nesta única tela. A planilha marcada como <b>ATIVA</b> é a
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
      <input
        ref={inputPP}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void lerPP(f);
          e.target.value = "";
        }}
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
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

      {previaPP && (
        <section className="mt-5 rounded-2xl border border-primary/50 bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="size-4" /> Porta-Palete — {previaPP.p.nomeArquivo}
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
            <Item rotulo="Posições" valor={previaPP.p.posicoes.length} />
            <Item rotulo="Novas" valor={previaPP.p.novos} />
            <Item rotulo="Alteradas" valor={previaPP.p.alterados} />
            <Item rotulo="Removidas" valor={previaPP.p.removidos} />
          </dl>
          {previaPP.p.erros.length > 0 && (
            <ul className="mt-3 max-h-40 space-y-0.5 overflow-auto text-[11px] text-muted-foreground">
              {previaPP.p.erros.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" disabled={aplicando} onClick={() => setPreviaPP(null)}>
              Cancelar
            </Button>
            <Button disabled={aplicando || !previaPP.p.posicoes.length} onClick={confirmarPP}>
              Confirmar Porta-Palete
            </Button>
          </div>
        </section>
      )}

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
