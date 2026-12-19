import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Barcode, Boxes, Check, ClipboardList, Download, Loader2, PackageCheck, RefreshCw, ScanLine, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COLABORADORES } from "@/lib/colaboradores";
import { extrairSku, skusDaPosicao } from "@/lib/sku";
import { enderecoLongo } from "@/lib/endereco";
import { useApp } from "@/lib/store";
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
      { title: "Reposição — VD AMS" },
      { name: "description", content: "Separação de caixas para reposição e confirmação da retirada física." },
    ],
  }),
  component: Reposicao,
});


function FrenteLoja() {
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const posicoes = useApp((s) => s.posicoes);
  const materiais = useApp((s) => s.materiais);
  const [codigo, setCodigo] = useState("");
  const [skuAtivo, setSkuAtivo] = useState("");
  const [itens, setItens] = useState<Array<{ chave: string; sku: string; descricao: string; endereco: string; quantidade: string }>>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerLeitura = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!pronto) void carregar();
    return () => { if (timerLeitura.current) clearTimeout(timerLeitura.current); };
  }, [pronto, carregar]);

  const descricaoPorSku = useMemo(() => new Map(materiais.map((m) => [m.sku, m.descricao])), [materiais]);
  const origens = useMemo(() => {
    if (!skuAtivo) return [];
    return posicoes.filter((p) => {
      const rua = (p.estacao || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^rua\s*/i, "").trim().toUpperCase();
      return rua !== "PDV" && skusDaPosicao(p.codigo).includes(skuAtivo);
    }).sort((a, b) => enderecoLongo(a).localeCompare(enderecoLongo(b), "pt-BR", { numeric: true }));
  }, [posicoes, skuAtivo]);

  const bipar = (valor = codigo) => {
    const sku = extrairSku(valor);
    setCodigo("");
    if (!sku) { inputRef.current?.focus(); return; }
    const encontrados = posicoes.filter((p) => skusDaPosicao(p.codigo).includes(sku));
    const disponiveis = encontrados.filter((p) => {
      const rua = (p.estacao || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^rua\s*/i, "").trim().toUpperCase();
      return rua !== "PDV";
    });
    if (!disponiveis.length) {
      setSkuAtivo("");
      toast.error(encontrados.length
        ? "O SKU " + sku + " só está endereçado no PDV. Não há endereço de origem no estoque."
        : "SKU " + sku + " não encontrado nos endereços do estoque.");
      inputRef.current?.focus();
      return;
    }
    setSkuAtivo(sku);
    somSucesso();
    inputRef.current?.focus();
  };

  const adicionar = (posicao: (typeof origens)[number]) => {
    const chave = skuAtivo + "||" + posicao.id;
    setItens((atuais) => atuais.some((item) => item.chave === chave) ? atuais : [...atuais, {
      chave, sku: skuAtivo, descricao: descricaoPorSku.get(skuAtivo) || "",
      endereco: enderecoLongo(posicao), quantidade: "",
    }]);
    setSkuAtivo("");
    inputRef.current?.focus();
    toast.success("Endereço de origem adicionado à lista.");
  };

  const baixarFolha = () => {
    if (!itens.length) return;
    const escapar = (valor: unknown) => String(valor ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
    const temQuantidade = itens.some((item) => item.quantidade.trim());
    const linhas = itens.map((item) => `<tr><td class="sku">${escapar(item.sku)}</td><td>${escapar(item.descricao || "—")}</td><td>${escapar(item.endereco)}</td>${temQuantidade ? `<td>${escapar(item.quantidade.trim())}</td>` : ""}<td><span class="check"></span></td></tr>`).join("");
    const data = new Date();
    const documento = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VD AMS — Folha de Reposição</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:32px;color:#172033;background:#fff;font:14px Arial,sans-serif}main{max-width:900px;margin:auto}.topo{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:18px;border-bottom:3px solid #1e4f91}.marca{display:flex;align-items:center;gap:12px}.icone{display:grid;place-items:center;width:46px;height:46px;border-radius:11px;background:#1e4f91;color:white;font-size:24px;font-weight:bold}.marca strong{display:block;font-size:19px}.marca small{display:block;margin-top:3px;color:#64748b;font-size:10px;letter-spacing:3px}h1{margin:0;text-align:right;font-size:28px}.sub{margin:4px 0 0;text-align:right;color:#64748b}.meta{display:flex;flex-wrap:wrap;gap:18px;margin:20px 0;padding:12px;background:#f1f5f9;border:1px solid #dbe3ed;border-radius:7px}table{width:100%;border-collapse:collapse}th{padding:11px 9px;background:#1e4f91;color:#fff;text-align:left;font-size:11px;text-transform:uppercase}td{padding:12px 9px;border-bottom:1px solid #dbe3ed}.sku{font-family:monospace;font-weight:bold;font-size:15px}.check{display:inline-block;width:16px;height:16px;border:1.5px solid #64748b;border-radius:3px}footer{margin-top:28px;padding-top:10px;border-top:1px solid #dbe3ed;text-align:center;color:#64748b;font-size:11px}.acoes{display:flex;justify-content:flex-end;margin-bottom:18px}.acoes button{padding:10px 16px;border:0;border-radius:7px;background:#1e4f91;color:white;font-weight:bold}@media print{body{padding:0}.acoes{display:none}tr{break-inside:avoid}@page{size:A4 portrait;margin:14mm}}@media(max-width:600px){body{padding:16px}.icone{width:38px;height:38px}.marca strong{font-size:15px}h1{font-size:21px}th,td{padding:8px 5px;font-size:11px}}
</style></head><body><main><div class="acoes"><button onclick="window.print()">Imprimir / Salvar em PDF</button></div><header class="topo"><div class="marca"><span class="icone">▦</span><div><strong>VD AMS</strong></div></div><div><h1>Reposição</h1><p class="sub">Folha de separação — Frente de Loja</p></div></header><div class="meta"><span><b>Data:</b> ${escapar(data.toLocaleDateString("pt-BR"))}</span><span><b>Colaborador:</b> ________________________</span><span><b>Produtos:</b> ${itens.length}</span></div><table><thead><tr><th>SKU</th><th>Produto</th><th>Endereço de origem</th>${temQuantidade ? "<th>Quantidade</th>" : ""}<th>Conferido</th></tr></thead><tbody>${linhas}</tbody></table><footer>VD AMS · Documento de apoio para separação da reposição da frente de loja</footer></main></body></html>`;
    const arquivo = new Blob([documento], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = `VD-AMS-Reposicao-Frente-Loja-${data.toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Folha baixada. Abra o arquivo para imprimir ou salvar em PDF.");
  };

  return (
    <>
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ScanLine className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold tracking-tight">Reposição da frente de loja</h2>
            <p className="mt-1 text-sm text-muted-foreground">Bipe o produto para localizar os endereços de origem no estoque. O endereço PDV é ignorado automaticamente.</p>
          </div>
        </div>
        <form className="mt-4 flex gap-2" onSubmit={(ev) => { ev.preventDefault(); bipar(inputRef.current?.value ?? codigo); }}>
          <div className="relative min-w-0 flex-1">
            <Input ref={inputRef} autoFocus value={codigo} onPointerDown={liberarAudio} onFocus={liberarAudio} onChange={(ev) => { const valor = ev.target.value; setCodigo(valor); if (timerLeitura.current) clearTimeout(timerLeitura.current); if (valor.replace(/\D/g, "").length >= 5) { timerLeitura.current = setTimeout(() => bipar(valor), 450); } }} onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); bipar(ev.currentTarget.value); } }} placeholder="Bipe ou digite o código do produto" inputMode="numeric" autoComplete="off" className="h-10 rounded-lg border-border/70 bg-background px-3 text-sm tracking-normal shadow-none focus-visible:ring-primary/20" aria-label="Código do produto para frente de loja" />
          </div>
          <Button type="submit" className="h-10 shrink-0 rounded-lg px-3"><ScanLine className="size-4 sm:mr-1" /><span className="hidden sm:inline">Consultar</span></Button>
        </form>
        <p className="mt-2 text-[11px] text-muted-foreground">Se houver mais de um endereço no estoque, escolha de qual posição será retirado. Esta modalidade não altera o status do estoque.</p>
      </section>

      {skuAtivo && <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Produto bipado</p>
          <p className="mt-0.5 font-mono text-lg font-bold">{skuAtivo}</p>
          <p className="text-xs text-muted-foreground">{descricaoPorSku.get(skuAtivo) || "Descrição não cadastrada"} · {origens.length} {origens.length === 1 ? "origem encontrada" : "origens encontradas"}</p>
        </div>
        <div className="divide-y divide-border">
          {origens.map((p) => {
            const chave = skuAtivo + "||" + p.id;
            const adicionado = itens.some((item) => item.chave === chave);
            return <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><p className="font-semibold">{enderecoLongo(p)}</p><p className="text-xs text-muted-foreground">{p.label}</p></div>
              <Button size="sm" variant={adicionado ? "outline" : "default"} disabled={adicionado} onClick={() => adicionar(p)}>{adicionado ? "Adicionado" : "Adicionar origem"}</Button>
            </div>;
          })}
        </div>
      </section>}

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div><h3 className="font-semibold">Lista de reposição — Frente de Loja</h3><p className="text-xs text-muted-foreground">{itens.length} {itens.length === 1 ? "origem selecionada" : "origens selecionadas"}</p></div>
          {itens.length > 0 && <Button size="sm" variant="outline" onClick={baixarFolha}><Download className="size-4" /> Baixar folha</Button>}
        </div>
        {itens.length ? <div className="divide-y divide-border">{itens.map((item) => <div key={item.chave} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1"><p className="font-mono font-semibold">{item.sku} <span className="font-sans font-normal text-muted-foreground">{item.descricao}</span></p><p className="text-xs text-muted-foreground">{item.endereco}</p>{item.quantidade.trim() && <p className="mt-1 text-xs font-medium">Quantidade: {item.quantidade}</p>}</div>
          <label className="flex w-28 flex-col gap-1 text-[10px] text-muted-foreground">Quantidade opcional<Input type="number" min="1" step="1" value={item.quantidade} onChange={(ev) => setItens((lista) => lista.map((x) => x.chave === item.chave ? { ...x, quantidade: ev.target.value } : x))} placeholder="Opcional" className="h-9" /></label>
          <Button size="icon" variant="ghost" aria-label="Remover da lista" onClick={() => setItens((lista) => lista.filter((x) => x.chave !== item.chave))}><X className="size-4" /></Button>
        </div>)}</div> : <div className="px-4 py-7 text-center text-sm text-muted-foreground">Bipe um produto e adicione um endereço de origem para montar a lista.</div>}
      </section>
    </>
  );
}


function Reposicao() {
  const [modo, setModo] = useState<"estoque" | "frente-loja">("estoque");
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

  const baixarFolha = () => {
    if (!itensSelecionados.length) return;
    const escapar = (valor: unknown) => String(valor ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
    const grupos = new Map<string, EspacoCaixa[]>();
    for (const item of itensSelecionados) {
      const sku = skusDaPosicao(item.sku).join("; ") || item.sku;
      const atual = grupos.get(sku) ?? [];
      atual.push(item);
      grupos.set(sku, atual);
    }
    const linhas = Array.from(grupos.entries()).flatMap(([sku, posicoes]) =>
      posicoes.map((posicao, index) => `<tr><td class="sku">${index === 0 ? escapar(sku) : ""}</td><td>${escapar(posicao.endereco)} · espaço ${escapar(posicao.slot)}</td><td>${escapar(posicao.validade ? rotuloValidade(posicao.validade) : "—")}</td><td><span class="check"></span></td></tr>`).join(""),
    ).join("");
    const data = new Date();
    const documento = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VD AMS — Folha de Reposição</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:32px;color:#172033;background:#fff;font:14px Arial,sans-serif}main{max-width:900px;margin:auto}.topo{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:18px;border-bottom:3px solid #1e4f91}.marca{display:flex;align-items:center;gap:12px}.icone{display:grid;place-items:center;width:46px;height:46px;border-radius:11px;background:#1e4f91;color:white;font-size:24px;font-weight:bold}.marca strong{display:block;font-size:19px}.marca small{display:block;margin-top:3px;color:#64748b;font-size:10px;letter-spacing:3px}h1{margin:0;text-align:right;font-size:28px}.sub{margin:4px 0 0;text-align:right;color:#64748b}.meta{display:flex;flex-wrap:wrap;gap:18px;margin:20px 0;padding:12px;background:#f1f5f9;border:1px solid #dbe3ed;border-radius:7px}table{width:100%;border-collapse:collapse}th{padding:11px 9px;background:#1e4f91;color:#fff;text-align:left;font-size:11px;text-transform:uppercase}td{padding:12px 9px;border-bottom:1px solid #dbe3ed}.sku{font-family:monospace;font-weight:bold;font-size:15px}.check{display:inline-block;width:16px;height:16px;border:1.5px solid #64748b;border-radius:3px}footer{margin-top:28px;padding-top:10px;border-top:1px solid #dbe3ed;text-align:center;color:#64748b;font-size:11px}.acoes{display:flex;justify-content:flex-end;margin-bottom:18px}.acoes button{padding:10px 16px;border:0;border-radius:7px;background:#1e4f91;color:white;font-weight:bold}@media print{body{padding:0}.acoes{display:none}tr{break-inside:avoid}@page{size:A4 portrait;margin:14mm}}@media(max-width:600px){body{padding:16px}.icone{width:38px;height:38px}.marca strong{font-size:15px}h1{font-size:21px}th,td{padding:8px 5px;font-size:11px}}
</style></head><body><main><div class="acoes"><button onclick="window.print()">Imprimir / Salvar em PDF</button></div><header class="topo"><div class="marca"><span class="icone">▦</span><div><strong>VD AMS</strong></div></div><div><h1>Reposição</h1><p class="sub">Folha de separação de caixas</p></div></header><div class="meta"><span><b>Data:</b> ${escapar(data.toLocaleDateString("pt-BR"))}</span><span><b>Colaborador:</b> ${escapar(colaborador || "________________________")}</span><span><b>Posições:</b> ${itensSelecionados.length}</span></div><table><thead><tr><th>SKU</th><th>Posição no Porta-Palete</th><th>Validade</th><th>Conferido</th></tr></thead><tbody>${linhas}</tbody></table><footer>VD AMS · Documento de apoio para separação de reposição</footer></main></body></html>`;
    const arquivo = new Blob([documento], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = `VD-AMS-Reposicao-${data.toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Folha baixada. Abra o arquivo para imprimir ou salvar em PDF.");
  };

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
      <div className="mx-auto max-w-5xl space-y-3">
        <section className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Modalidade</span>
          <div className="inline-flex rounded-lg border border-border/70 bg-muted/35 p-1">
            <button type="button" aria-pressed={modo === "estoque"} onClick={() => setModo("estoque")} className={cn("min-h-8 rounded-md px-3 text-xs font-semibold transition-colors", modo === "estoque" ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}>Reposição de estoque</button>
            <button type="button" aria-pressed={modo === "frente-loja"} onClick={() => setModo("frente-loja")} className={cn("min-h-8 rounded-md px-3 text-xs font-semibold transition-colors", modo === "frente-loja" ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}>Frente de loja</button>
          </div>
        </section>
        {modo === "frente-loja" ? <FrenteLoja /> : <>
        <section className="rounded-xl border border-border/70 bg-card px-3 py-3 shadow-[0_2px_10px_rgba(15,35,65,0.035)] sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary"><ScanLine className="size-[18px]" /></span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold tracking-tight">Bipagem de produtos</h2>
                <p className="text-[11px] text-muted-foreground">Leia os SKUs e selecione as caixas que serão retiradas</p>
              </div>
            </div>
            <span className="hidden rounded-full border border-success/25 bg-success/5 px-2.5 py-1 text-[10px] font-semibold text-success sm:inline-flex">Retirada somente ao finalizar</span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_220px]">
            <form className="flex min-w-0 gap-2" onSubmit={(ev) => { ev.preventDefault(); bipar(inputRef.current?.value ?? codigo); }}>
              <div className="relative min-w-0 flex-1">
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
                    if (valor.replace(/\D/g, "").length >= 5) {
                      timerLeitura.current = setTimeout(() => bipar(valor), 450);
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
                  className="h-11 px-3 text-sm tracking-normal"
                  aria-label="Código do produto"
                />
              </div>
              <Button type="submit" className="h-11 shrink-0"><ScanLine className="size-4 sm:mr-1" /><span className="hidden sm:inline">Consultar</span></Button>
            </form>
            <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
              Colaborador responsável pela retirada
              <select value={colaborador} onChange={(ev) => setColaborador(ev.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20">
                <option value="">Selecione o colaborador</option>
                {COLABORADORES.map((nome) => <option key={nome} value={nome}>{nome}</option>)}
              </select>
            </label>
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground sm:hidden">As caixas só serão marcadas como retiradas após a confirmação final.</p>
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
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-border/70 bg-muted/15 px-3 py-2.5 text-xs text-muted-foreground">
            <ScanLine className="size-4 shrink-0 text-primary/70" />
            <span><strong className="font-semibold text-foreground">Aguardando leitura.</strong> As caixas encontradas aparecerão aqui para seleção.</span>
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-[0_2px_10px_rgba(15,35,65,0.035)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-primary/8 text-primary"><ClipboardList className="size-[18px]" /></span>
              <div>
                <h3 className="text-sm font-bold">Lista de reposição</h3>
                <p className="text-[11px] text-muted-foreground">{itensSelecionados.length} {itensSelecionados.length === 1 ? "posição selecionada" : "posições selecionadas"}</p>
              </div>
            </div>
            {itensSelecionados.length > 0 && (
              <Button size="sm" variant="outline" onClick={baixarFolha} disabled={finalizando}>
                <Download className="size-4" /> Baixar folha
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
            <div className="px-3 py-4 text-center text-xs text-muted-foreground">Nenhuma caixa selecionada. Continue bipando os produtos para montar a lista.</div>
          )}
        </section>


        <section className="replenicao-print" aria-hidden="true">
          <header className="replenicao-print-header">
            <div className="replenicao-print-brand">
              <span className="replenicao-print-mark"><Boxes size={24} strokeWidth={2.4} /></span>
              <div><strong>VD AMS</strong></div>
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
          <footer className="replenicao-print-footer">VD AMS · Documento de apoio para separação de reposição</footer>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-1 py-2">
          <p className="text-xs text-muted-foreground">{carregando ? "Carregando endereços..." : `${espacos.length} espaços do Porta-Palete carregados`}</p>
          <Button size="sm" variant="ghost" onClick={() => void atualizar()} disabled={sincronizando}>
            {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Atualizar
          </Button>
        </div>
        </>}
      </div>
    </AppShell>
  );
}
