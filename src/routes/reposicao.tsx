import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Barcode, Loader2, PackageCheck, RefreshCw, ScanLine } from "lucide-react";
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
  STATUS_DISPONIVEL,
  STATUS_RETIRADA,
  type EspacoCaixa,
  type MudancaCaixa,
} from "@/lib/caixas";

export const Route = createFileRoute("/reposicao")({
  head: () => ({
    meta: [
      { title: "Reposição — VD ROCCO" },
      { name: "description", content: "Bipagem de produtos e retirada de caixas do Porta-Palete por validade." },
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
  const [gravando, setGravando] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filaRef = useRef<Promise<unknown>>(Promise.resolve());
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
      // Sem caixa no Porta-Palete: ignora silenciosamente, conforme o fluxo combinado.
      setSkuAtivo("");
      inputRef.current?.focus();
      return;
    }
    setSkuAtivo(sku);
    somSucesso();
    inputRef.current?.focus();
  };

  const aplicar = (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => {
    const anterior = espaco;
    setGravando(espaco.sheetRow);
    setEspacos((lista) => lista.map((item) => item.sheetRow === espaco.sheetRow ? { ...item, ...mudanca } : item));
    filaRef.current = filaRef.current.then(async () => {
      try {
        const confirmado = await salvarEspacoCaixa(anterior, mudanca, {
          acao,
          de: anterior.sku || null,
          responsavel: mudanca.responsavel ?? anterior.responsavel ?? null,
        });
        setEspacos((lista) => lista.map((item) => item.sheetRow === confirmado.sheetRow ? confirmado : item));
        toast.success(acao === "Retirada para Reposição" ? "Retirada registrada no Porta-Palete." : "Caixa marcada como disponível novamente.");
      } catch (erro) {
        setEspacos((lista) => lista.map((item) => item.sheetRow === anterior.sheetRow ? anterior : item));
        toast.error(erro instanceof Error ? erro.message : "Falha ao salvar a retirada.");
      } finally {
        setGravando(null);
      }
    });
  };

  const retirar = (e: EspacoCaixa) => {
    if (!colaborador) {
      toast.error("Selecione o colaborador que está realizando a retirada.");
      return;
    }
    aplicar(e, { status: STATUS_RETIRADA, responsavel: colaborador }, "Retirada para Reposição");
  };

  const repor = (e: EspacoCaixa) =>
    aplicar(e, { status: STATUS_DISPONIVEL, responsavel: "" }, "Reposição de Caixa");

  return (
    <AppShell title="Reposição">
      <div className="mx-auto max-w-4xl space-y-4">
        <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ScanLine className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold tracking-tight">Bipagem de produtos com baixo volume</h2>
              <p className="mt-1 text-sm text-muted-foreground">Passe pela rua e leia os códigos. Quando houver caixa no Porta-Palete, todas as posições serão listadas pela validade mais próxima.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <form className="flex min-w-0 gap-2" onSubmit={(ev) => { ev.preventDefault(); bipar(); }}>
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
                    // Leitores Bluetooth/USB normalmente enviam a sequência rapidamente.
                    // O Enter continua sendo aceito como confirmação imediata.
                    if (valor.replace(/\D/g, "").length >= 8) {
                      timerLeitura.current = setTimeout(() => bipar(valor), 220);
                    }
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter") {
                      ev.preventDefault();
                      bipar();
                    }
                  }}
                  placeholder="Bipe o código de barras"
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
          <p className="mt-2 text-[11px] text-muted-foreground">Use leitor USB/Bluetooth ou digite o código e confirme. Códigos sem caixa cadastrada são ignorados automaticamente.</p>
        </section>

        {skuAtivo ? (
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Resultado da bipagem</p>
                <p className="mt-0.5 font-mono text-lg font-bold">{skuAtivo}</p>
                <p className="text-xs text-muted-foreground">{correspondencias.length} {correspondencias.length === 1 ? "posição encontrada" : "posições encontradas"}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => { setSkuAtivo(""); setCodigo(""); inputRef.current?.focus(); }}>Nova bipagem</Button>
            </div>
            <div className="divide-y divide-border">
              {correspondencias.map((e, index) => {
                const retirado = estaRetirada(e.status);
                const salvando = gravando === e.sheetRow;
                return (
                  <article key={e.sheetRow} className={cn("flex flex-wrap items-center gap-3 px-4 py-3 transition-colors", retirado && "bg-muted/30")}>
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-xs font-bold">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{e.endereco} <span className="font-normal text-muted-foreground">· espaço {e.slot}</span></p>
                      <p className="truncate text-xs text-muted-foreground">{e.descricao || "Produto sem descrição"}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={cn("font-medium", retirado ? "text-muted-foreground" : "text-success")}>{retirado ? `Retirado por ${e.responsavel || "colaborador não informado"}` : "Disponível para retirada"}</span>
                        <span className="text-muted-foreground">Validade: {e.validade ? rotuloValidade(e.validade) : "não cadastrada"}</span>
                        {!retirado && index === 0 && e.validade && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">Sugestão FEFO</span>}
                      </div>
                    </div>
                    {retirado ? (
                      <Button size="sm" variant="outline" disabled={salvando} onClick={() => repor(e)}>{salvando ? <Loader2 className="size-4 animate-spin" /> : "Repor"}</Button>
                    ) : (
                      <Button size="sm" disabled={salvando} onClick={() => retirar(e)}>{salvando ? <Loader2 className="size-4 animate-spin" /> : <><PackageCheck className="size-4" /> Retirar</>}</Button>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-5 py-10 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><ScanLine className="size-6" /></span>
            <p className="mt-3 font-semibold">Aguardando bipagem</p>
            <p className="mt-1 text-sm text-muted-foreground">As posições do Porta-Palete aparecerão aqui quando o produto tiver caixa cadastrada.</p>
          </div>
        )}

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
