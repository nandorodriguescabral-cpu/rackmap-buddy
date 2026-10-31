import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Barcode, Boxes, Check, ClipboardList, Loader2, PackageCheck, Printer, RefreshCw, ScanLine, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COLABORADORES } from "@/lib/colaboradores";
import { extrairSku, skusDaPosicao } from "@/lib/sku";
import { liberarAudio, somSucesso } from "@/lib/sons";
import {
  carregarCaixas,
  enviarPendentesCaixas,
  iniciarSyncCaixas,
  salvarEspacoCaixa,
  estaRetirada,
  rotuloValidade,
  STATUS_RETIRADA,
  type EspacoCaixa,
} from "@/lib/caixas";

export const Route = createFileRoute("/reposicao")({
  head: () => ({
    meta: [
      { title: "Reposição — VD ROCCO" },
      { name: "description", content: "Separação de caixas para reposição e confirmação da retirada física." },
    ],
  }),
  component: Reposicao,
});

function Reposicao() {
  const [espacos, setEspacos] = useState<EspacoCaixa[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [skuAtivo, setSkuAtivo] = useState("");
  const [colaborador, setColaborador] = useState("");
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [finalizando, setFinalizando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerLeitura = useRef<ReturnType<typeof setTimeout> | null>(null);

  const atualizar = useCallback(async (silencioso = false) => {
    if (!silencioso) setSincronizando(true);
    try {
      const lista = await carregarCaixas();
      setEspacos(lista);
    } catch (erro) {
      if (!silencioso) toast.error(erro instanceof Error ? erro.message : "Não foi possível atualizar o Porta-Palete.");
    } finally {
      setCarregando(false);
      setSincronizando(false);
    }
  }, []);

  useEffect(() => {
    iniciarSyncCaixas();
    void atualizar();
    const aoVoltar = () => { if (document.visibilityState === "visible") void atualizar(true); };
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      if (timerLeitura.current) clearTimeout(timerLeitura.current);
      window.removeEventListener("focus", aoVoltar);
      document.removeEventListener("visibilitychange", aoVoltar);
      void enviarPendentesCaixas().catch(() => {});
    };
  }, [atualizar]);

  const correspondencias = useMemo(() => {
    if (!skuAtivo) return [];
    return espacos
      .filter((e) => skusDaPosicao(e.sku).includes(skuAtivo))
      .sort((a, b) => {
        const retiradoA = estaRetirada(a.status);
        const retiradoB = estaRetirada(b.status);
        if (retiradoA !== retiradoB) return retiradoA ? 1 : -1;
        if (!a.validade && b.validade) return 1;
        if (a.validade && !b.validade) return -1;
        const validade = (a.validade ?? "").localeCompare(b.validade ?? "");
        if (validade) return validade;
        return a.endereco.localeCompare(b.endereco, "pt-BR", { numeric: true }) || a.slot - b.slot;
      });
  }, [espacos, skuAtivo]);

  const itensSelecionados = useMemo(
    () => selecionados.map((row) => espacos.find((e) => e.sheetRow === row)).filter((e): e is EspacoCaixa => Boolean(e) && !estaRetirada(e!.status)),
    [espacos, selecionados],
  );

  const gruposImpressao = useMemo(() => {
    const grupos = new Map<string, EspacoCaixa[]>();
    for (const item of itensSelecionados) {
      const sku = skusDaPosicao(item.sku).join("; ") || item.sku;
      const atual = grupos.get(sku) ?? [];
      atual.push(item);
      grupos.set(sku, atual);
    }
    return Array.from(grupos.entries()).map(([sku, posicoes]) => ({ sku, posicoes }));
  }, [itensSelecionados]);

  const bipar = (valor = codigo) => {
    if (timerLeitura.current) clearTimeout(timerLeitura.current);
    const sku = extrairSku(valor);
    setCodigo("");
    if (!sku) {
      inputRef.current?.focus();
      return;
    }
    const encontrados = espacos.filter((e) => skusDaPosicao(e.sku).includes(sku));
    if (!encontrados.length) {
      setSkuAtivo("");
      toast.error(`SKU ${sku} não encontrado no Porta-Palete.`, { duration: 3500 });
      inputRef.current?.focus();
      return;
    }
    setSkuAtivo(sku);
    somSucesso();
    inputRef.current?.focus();
  };

  const alternarSelecao = (espaco: EspacoCaixa) => {
    if (estaRetirada(espaco.status)) {
      toast.error("Essa posição já consta como retirada no Porta-Palete.");
      return;
    }
    setSelecionados((atuais) =>
      atuais.includes(espaco.sheetRow)
        ? atuais.filter((row) => row !== espaco.sheetRow)
        : [...atuais, espaco.sheetRow],
    );
  };

  const removerSelecionado = (row: number) =>
    setSelecionados((atuais) => atuais.filter((item) => item !== row));

  const finalizarRetirada = async () => {
    if (!itensSelecionados.length) {
      toast.error("Selecione ao menos uma posição para retirar.");
      return;
    }
    if (!colaborador) {
      toast.error("Selecione o colaborador responsável pela retirada.");
      return;
    }

    setFinalizando(true);
    let concluidos = 0;
    try {
      for (const espaco of itensSelecionados) {
        const confirmado = await salvarEspacoCaixa(
          espaco,
          { status: STATUS_RETIRADA, responsavel: colaborador },
          {
            acao: "Retirada para Reposição",
            de: espaco.sku || null,
            responsavel: colaborador,
          },
        );
        setEspacos((lista) => lista.map((item) => item.sheetRow === confirmado.sheetRow ? confirmado : item));
        setSelecionados((lista) => lista.filter((row) => row !== espaco.sheetRow));
        concluidos += 1;
      }
      toast.success(`${concluidos} ${concluidos === 1 ? "posição retirada" : "posições retiradas"} e atualizadas no Porta-Palete.`);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível concluir todas as retiradas. Confira a lista antes de tentar novamente.");
    } finally {
      setFinalizando(false);
      inputRef.current?.focus();
    }
  };

  return (
    <AppShell title="Reposição">
      <div className="mx-auto max-w-4xl space-y-4">
        <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ScanLine className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold tracking-tight">Bipagem de produtos com baixo volume</h2>
              <p className="mt-1 text-sm text-muted-foreground">Bipe os produtos ao percorrer a rua. Se houver caixas no Porta-Palete, selecione as posições que entrarão na lista. A retirada só será registrada quando você finalizar a operação.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <form className="flex min-w-0 gap-2" onSubmit={(ev) => { ev.preventDefault(); bipar(inputRef.current?.value ?? codigo); }}>
              <div className="relative min-w-0 flex-1">
                <Barcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  autoFocus
                  value={codigo}
                  onPointerDown={liberarAudio}
                  onFocus={liberarAudio}
                  onChange={(ev) => {
                    const valor = ev.target.value;
                    setCodigo(valor);
                    if (timerLeitura.current) clearTimeout(timerLeitura.current);
                    if (valor.replace(/\D/g, "").length >= 8) {
                      timerLeitura.current = setTimeout(() => bipar(valor), 220);
                    }
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter") {
                      ev.preventDefault();
                      bipar(ev.currentTarget.value);
                    }
                  }}
                  placeholder="Bipe ou digite o código"
                  inputMode="numeric"
                  autoComplete="off"
                  className="h-11 pl-9 font-mono"
                  aria-label="Código do produto"
                />
              </div>
              <Button type="submit" className="h-11 shrink-0"><ScanLine className="size-4 sm:mr-1" /><span className="hidden sm:inline">Consultar</span></Button>
            </form>
            <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
              Colaborador responsável pela retirada
              <select value={colaborador} onChange={(ev) => setColaborador(ev.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                <option value="">Selecione o colaborador</option>
                {COLABORADORES.map((nome) => <option key={nome} value={nome}>{nome}</option>)}
              </select>
            </label>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">As posições selecionadas permanecem disponíveis no Porta-Palete até a confirmação da retirada física.</p>
        </section>

        {skuAtivo ? (
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Resultado da bipagem</p>
                <p className="mt-0.5 font-mono text-lg font-bold">{skuAtivo}</p>
                <p className="text-xs text-muted-foreground">{correspondencias.length} {correspondencias.length === 1 ? "posição encontrada" : "posições encontradas"} · ordem de validade mais próxima</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => { setSkuAtivo(""); setCodigo(""); inputRef.current?.focus(); }}>Limpar resultado</Button>
            </div>
            <div className="divide-y divide-border">
              {correspondencias.map((e, index) => {
                const retirado = estaRetirada(e.status);
                const selecionado = selecionados.includes(e.sheetRow);
                return (
                  <article key={e.sheetRow} className={cn("flex flex-wrap items-center gap-3 px-4 py-3 transition-colors", selecionado && "bg-primary/5", retirado && "bg-muted/30")}>
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-xs font-bold">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{e.endereco} <span className="font-normal text-muted-foreground">· espaço {e.slot}</span></p>
                      <p className="truncate text-xs text-muted-foreground">{e.descricao || "Produto sem descrição"}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={cn("font-medium", retirado ? "text-muted-foreground" : selecionado ? "text-primary" : "text-success")}>{retirado ? `Retirado por ${e.responsavel || "colaborador não informado"}` : selecionado ? "Na lista de reposição" : "Disponível para seleção"}</span>
                        <span className="text-muted-foreground">Validade: {e.validade ? rotuloValidade(e.validade) : "não cadastrada"}</span>
                        {!retirado && index === 0 && e.validade && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">Sugestão FEFO</span>}
                      </div>
                    </div>
                    <Button size="sm" variant={selecionado ? "outline" : "default"} disabled={retirado || finalizando} onClick={() => alternarSelecao(e)}>
                      {retirado ? "Já retirada" : selecionado ? <><Check className="size-4" /> Selecionado</> : "Selecionar"}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-5 py-8 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><ScanLine className="size-6" /></span>
            <p className="mt-3 font-semibold">Aguardando bipagem</p>
            <p className="mt-1 text-sm text-muted-foreground">As posições do Porta-Palete aparecerão aqui quando o produto tiver caixa cadastrada.</p>
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><ClipboardList className="size-5" /></span>
              <div>
                <h3 className="font-semibold">Lista de reposição</h3>
                <p className="text-xs text-muted-foreground">{itensSelecionados.length} {itensSelecionados.length === 1 ? "posição selecionada" : "posições selecionadas"}</p>
              </div>
            </div>
            {itensSelecionados.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => window.print()} disabled={finalizando}>
                <Printer className="size-4" /> Imprimir folha
              </Button>
            )}
            {selecionados.length > 0 && <Button size="sm" variant="ghost" disabled={finalizando} onClick={() => setSelecionados([])}>Limpar lista</Button>}
          </div>
          {itensSelecionados.length ? (
            <>
              <div className="divide-y divide-border">
                {itensSelecionados.map((e) => (
                  <div key={e.sheetRow} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{e.sku}</p>
                      <p className="text-xs text-muted-foreground">{e.endereco} · espaço {e.slot} · validade {e.validade ? rotuloValidade(e.validade) : "não cadastrada"}</p>
                    </div>
                    <Button size="icon" variant="ghost" aria-label="Remover da lista" disabled={finalizando} onClick={() => removerSelecionado(e.sheetRow)}><X className="size-4" /></Button>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3 border-t border-border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">A lista ainda não altera o status das caixas. Confirme somente quando a retirada física for começar ou tiver sido realizada.</p>
                <Button onClick={() => void finalizarRetirada()} disabled={finalizando || !itensSelecionados.length} className="shrink-0">
                  {finalizando ? <><Loader2 className="size-4 animate-spin" /> Finalizando...</> : <><PackageCheck className="size-4" /> Finalizar retirada ({itensSelecionados.length})</>}
                </Button>
              </div>
            </>
          ) : (
            <div className="px-4 py-7 text-center text-sm text-muted-foreground">Nenhuma posição selecionada. Continue bipando e selecionando as caixas necessárias.</div>
          )}
        </section>


        <section className="replenicao-print" aria-hidden="true">
          <header className="replenicao-print-header">
            <div className="replenicao-print-brand">
              <span className="replenicao-print-mark"><Boxes size={24} strokeWidth={2.4} /></span>
              <div><strong>VD ROCCO</strong><small>LITORAL</small></div>
            </div>
            <div className="replenicao-print-title">
              <h1>Reposição</h1>
              <p>Folha de separação de caixas</p>
            </div>
          </header>
          <div className="replenicao-print-meta">
            <span><strong>Data:</strong> {new Date().toLocaleDateString("pt-BR")}</span>
            <span><strong>Colaborador:</strong> {colaborador || "________________________"}</span>
            <span><strong>Posições:</strong> {itensSelecionados.length}</span>
          </div>
          <table className="replenicao-print-table">
            <thead><tr><th>SKU</th><th>Posição no Porta-Palete</th><th>Validade</th><th>Conferido</th></tr></thead>
            <tbody>
              {gruposImpressao.flatMap((grupo) => grupo.posicoes.map((posicao, index) => (
                <tr key={posicao.sheetRow}>
                  <td className="replenicao-print-sku">{index === 0 ? grupo.sku : ""}</td>
                  <td>{posicao.endereco} · espaço {posicao.slot}</td>
                  <td>{posicao.validade ? rotuloValidade(posicao.validade) : "—"}</td>
                  <td><span className="replenicao-print-check" /></td>
                </tr>
              )))}
            </tbody>
          </table>
          <footer className="replenicao-print-footer">VD ROCCO LITORAL · Documento de apoio para separação de reposição</footer>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5">
          <p className="text-xs text-muted-foreground">{carregando ? "Carregando endereços..." : `${espacos.length} espaços do Porta-Palete carregados`}</p>
          <Button size="sm" variant="ghost" onClick={() => void atualizar()} disabled={sincronizando}>
            {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Atualizar
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
