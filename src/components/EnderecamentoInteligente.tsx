import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Check, Loader2, Package, ScanBarcode, Sparkles, Weight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { extrairSku } from "@/lib/sku";
import { validadeParaIso, estaRetirada, ordemNatural } from "@/lib/caixas";
import type { EspacoCaixa } from "@/lib/caixas";
import { salvarPerfilEmbalagem, carregarPerfisEmbalagem, type PerfilEmbalagem } from "@/lib/perfil-embalagem";

type Props = {
  espacos: EspacoCaixa[];
  carregando: boolean;
  descricoesPorSku: ReadonlyMap<string, string>;
  onAlocar: (espaco: EspacoCaixa, sku: string, validade: string, descricao: string) => Promise<void>;
};

type Altura = PerfilEmbalagem["altura"];
type Peso = PerfilEmbalagem["peso"];
type LinhaArmazenagem = "frente" | "tras";

const slotsDaLinha = (linha: LinhaArmazenagem) => linha === "frente" ? [1, 2, 3] : [4, 5, 6];
const unidadesDaAltura = (altura: Altura) => altura === "alta" ? 1.5 : 1;
const capacidadeLinha = 3;

function normalizarValidade(texto: string) {
  const digitos = texto.replace(/\D/g, "").slice(0, 4);
  return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
}

export function EnderecamentoInteligente({ espacos, carregando, descricoesPorSku, onAlocar }: Props) {
  const [skuDigitado, setSkuDigitado] = useState("");
  const [sku, setSku] = useState("");
  const [validadeDigitada, setValidadeDigitada] = useState("");
  const [perfil, setPerfil] = useState<PerfilEmbalagem | null>(null);
  const [altura, setAltura] = useState<Altura | null>(null);
  const [peso, setPeso] = useState<Peso | null>(null);
  const [perfis, setPerfis] = useState<Record<string, PerfilEmbalagem>>({});
  const [carregandoPerfis, setCarregandoPerfis] = useState(true);
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [validandoSku, setValidandoSku] = useState(false);
  const [destino, setDestino] = useState<{ endereco: string; linha: LinhaArmazenagem } | null>(null);
  const [alocando, setAlocando] = useState(false);
  const inputSku = useRef<HTMLInputElement>(null);
  const inputValidade = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let ativo = true;
    void carregarPerfisEmbalagem().then((lista) => {
      if (!ativo) return;
      setPerfis(Object.fromEntries(lista.map((item) => [item.sku, item])));
    }).catch((erro: unknown) => {
      console.warn("[endereçamento] Não foi possível carregar a memória de embalagens", erro);
      toast.error("Não foi possível carregar a memória de caixas.");
    }).finally(() => { if (ativo) setCarregandoPerfis(false); });
    return () => { ativo = false; };
  }, []);

  const caixasPorPosicao = useMemo(() => {
    const mapa = new Map<string, EspacoCaixa[]>();
    for (const espaco of espacos) {
      const lista = mapa.get(espaco.endereco) ?? [];
      lista.push(espaco);
      mapa.set(espaco.endereco, lista);
    }
    for (const lista of mapa.values()) lista.sort((a, b) => a.slot - b.slot);
    return mapa;
  }, [espacos]);

  const racks = useMemo(() => {
    const mapa = new Map<string, { posicoes: Map<string, EspacoCaixa[]>; linhas: string[]; colunas: string[] }>();
    for (const [endereco, lista] of caixasPorPosicao) {
      const exemplo = lista[0];
      if (!exemplo) continue;
      const rack = mapa.get(exemplo.rack) ?? { posicoes: new Map(), linhas: [], colunas: [] };
      rack.posicoes.set(endereco, lista);
      if (!rack.linhas.includes(exemplo.linha)) rack.linhas.push(exemplo.linha);
      if (!rack.colunas.includes(exemplo.coluna)) rack.colunas.push(exemplo.coluna);
      mapa.set(exemplo.rack, rack);
    }
    return [...mapa.entries()].sort(([a], [b]) => ordemNatural(a, b)).map(([nome, dados]) => ({
      nome,
      linhas: dados.linhas.sort((a, b) => ordemNatural(b, a)),
      colunas: dados.colunas.sort(ordemNatural),
      posicoes: dados.posicoes,
    }));
  }, [caixasPorPosicao]);

  const candidatos = useMemo(() => {
    if (!perfil) return [];
    const encontrados: { endereco: string; linha: LinhaArmazenagem; rack: string; nivel: string; coluna: string; slot: number; ocupacao: number }[] = [];
    for (const [endereco, lista] of caixasPorPosicao) {
      const exemplo = lista[0];
      if (!exemplo) continue;
      for (const linha of ["frente", "tras"] as const) {
        const slots = slotsDaLinha(linha);
        const caixas = lista.filter((item) => slots.includes(item.slot) && item.sku.trim() && !estaRetirada(item.status));
        const vagas = slots.map((slot) => lista.find((item) => item.slot === slot)).filter((item): item is EspacoCaixa => Boolean(item && !item.sku.trim()));
        if (!vagas.length) continue;
        let ocupacao = 0;
        let desconhecida = false;
        for (const caixa of caixas) {
          const salvo = perfis[caixa.sku.trim()];
          if (!salvo) { desconhecida = true; break; }
          ocupacao += unidadesDaAltura(salvo.altura);
        }
        if (desconhecida) continue;
        const novaOcupacao = ocupacao + unidadesDaAltura(perfil.altura);
        if (novaOcupacao > capacidadeLinha) continue;
        const slot = vagas[0]!.slot;
        encontrados.push({ endereco, linha, rack: exemplo.rack, nivel: exemplo.linha, coluna: exemplo.coluna, slot, ocupacao: novaOcupacao });
      }
    }
    // Níveis são apresentados em ordem natural decrescente no mapa: o último é o inferior.
    // Caixas pesadas priorizam os níveis inferiores; leves priorizam os superiores.
    const niveis = [...new Set([...caixasPorPosicao.values()].map((lista) => lista[0]?.linha).filter((valor): valor is string => Boolean(valor)))].sort(ordemNatural);
    const quantidadePreferida = Math.max(1, Math.ceil(niveis.length / 2));
    const niveisPreferidos = new Set(perfil.peso === "pesada" ? niveis.slice(0, quantidadePreferida) : niveis.slice(-quantidadePreferida));
    const prioritarios = encontrados.filter((item) => niveisPreferidos.has(item.nivel));
    const listaSugerida = prioritarios.length ? prioritarios : encontrados;
    return listaSugerida.sort((a, b) => {
      const nivel = ordemNatural(a.nivel, b.nivel) * (perfil.peso === "pesada" ? 1 : -1);
      return nivel || (a.linha === b.linha ? 0 : a.linha === "frente" ? -1 : 1) || ordemNatural(a.rack, b.rack);
    });
  }, [caixasPorPosicao, perfil, perfis]);

  const skusSemPerfil = useMemo(() => [...new Set(espacos.filter((item) => item.sku.trim() && !estaRetirada(item.status) && !perfis[item.sku.trim()]).map((item) => item.sku.trim()))].sort(ordemNatural), [espacos, perfis]);

  const confirmarSku = async () => {
    const lido = skuDigitado.trim();
    if (!lido) return;
    setValidandoSku(true);
    try {
      const codigo = extrairSku(lido);
      if (!codigo) throw new Error("Não consegui identificar o SKU do código bipado.");
      const { data: fonte, error: erroFonte } = await supabase.from("fontes").select("ativa").eq("id", "base_geral").maybeSingle();
      if (erroFonte) throw new Error(erroFonte.message);
      if (!fonte?.ativa) throw new Error("A Base Geral não está ativa. Importe a Base Geral antes de endereçar.");
      const { data: produto, error } = await supabase.from("produtos").select("sku").eq("sku", codigo).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      if (!produto) throw new Error(`SKU ${codigo} não existe na Base Geral.`);
      setSku(codigo);
      const existente = perfis[codigo] ?? null;
      setPerfil(existente);
      setAltura(existente?.altura ?? null);
      setPeso(existente?.peso ?? null);
      setValidadeDigitada("");
      setDestino(null);
      if (existente) toast.success(`Produto ${codigo} reconhecido: caixa ${existente.altura} e ${existente.peso}.`);
      requestAnimationFrame(() => inputValidade.current?.focus());
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Falha ao validar o SKU.");
    } finally {
      setValidandoSku(false);
    }
  };

  const confirmarPerfil = async () => {
    if (!sku || !altura || !peso) return;
    setSalvandoPerfil(true);
    try {
      const salvo = await salvarPerfilEmbalagem({ sku, altura, peso });
      setPerfis((atual) => ({ ...atual, [sku]: salvo }));
      setPerfil(salvo);
      toast.success("Memória da embalagem salva para este produto.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar a classificação.");
    } finally {
      setSalvandoPerfil(false);
    }
  };

  const selecionarDestino = (endereco: string, linha: LinhaArmazenagem) => {
    setDestino({ endereco, linha });
  };

  const confirmarAlocacao = async () => {
    if (!sku || !perfil || !destino) return;
    const validade = validadeParaIso(validadeDigitada);
    if (!validade) {
      toast.error("Informe uma validade válida no formato MM/AA.");
      return;
    }
    const lista = caixasPorPosicao.get(destino.endereco) ?? [];
    const slot = slotsDaLinha(destino.linha).map((n) => lista.find((item) => item.slot === n)).find((item) => item && !item.sku.trim());
    if (!slot) {
      toast.error("Esta linha não possui espaço livre. Atualize o mapa e tente novamente.");
      return;
    }
    setAlocando(true);
    try {
      await onAlocar(slot, sku, validade, descricoesPorSku.get(sku) ?? "");
      toast.success(`Caixa ${sku} direcionada para ${destino.endereco} · ${destino.linha === "frente" ? "frente" : "trás"}.`);
      setSkuDigitado("");
      setSku("");
      setValidadeDigitada("");
      setPerfil(null);
      setAltura(null);
      setPeso(null);
      setDestino(null);
      requestAnimationFrame(() => inputSku.current?.focus());
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível concluir o endereçamento.");
    } finally {
      setAlocando(false);
    }
  };

  const campoPronto = Boolean(sku && perfil && validadeParaIso(validadeDigitada));
  const slotDestino = destino ? slotsDaLinha(destino.linha).map((n) => (caixasPorPosicao.get(destino.endereco) ?? []).find((item) => item.slot === n)).find((item) => item && !item.sku.trim()) : null;

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Porta-Palete · operação assistida</p>
            <h2 className="mt-1 text-xl font-bold tracking-tight">Endereçamento inteligente</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Bipe o produto e a validade. A memória reconhece a embalagem e destaca em verde os endereços compatíveis.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-[10px] font-semibold text-primary"><Sparkles className="size-3.5" /> Memória por SKU</span>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
          <section className="space-y-3 rounded-lg border border-border/70 bg-background/70 p-3">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground">1. Bipar produto</label>
            <div className="flex gap-2">
              <Input ref={inputSku} value={skuDigitado} onChange={(e) => setSkuDigitado(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void confirmarSku(); }} placeholder="Aguardando leitura do código..." className="h-11 font-mono" />
              <Button type="button" onClick={() => void confirmarSku()} disabled={validandoSku || !skuDigitado.trim()} className="h-11 shrink-0">{validandoSku ? <Loader2 className="size-4 animate-spin" /> : <ScanBarcode className="size-4" />} <span className="hidden sm:inline">Identificar</span></Button>
            </div>
            {sku && <p className="text-xs text-muted-foreground">SKU identificado: <strong className="font-mono text-foreground">{sku}</strong> · {descricoesPorSku.get(sku) || "Descrição não cadastrada"}</p>}
            <label className="block pt-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">2. Bipar validade (MM/AA)</label>
            <Input value={validadeDigitada} onChange={(e) => setValidadeDigitada(normalizarValidade(e.target.value))} ref={inputValidade} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!validadeParaIso(validadeDigitada)) { toast.error("Informe a validade no formato MM/AA."); return; } if (!perfil) { document.getElementById("classificacao-caixa")?.scrollIntoView({ behavior: "smooth", block: "center" }); toast.info("Classifique a altura e o peso da caixa para calcular as sugestões."); } else { document.getElementById("mapa-sugestoes")?.scrollIntoView({ behavior: "smooth", block: "start" }); toast.success("Validade reconhecida. Escolha uma das posições destacadas em verde."); } }} placeholder="MM/AA" inputMode="numeric" maxLength={5} className="h-11 font-mono" />
            {validadeDigitada && !validadeParaIso(validadeDigitada) && <p className="text-[11px] text-destructive">Validade inválida. Use MM/AA.</p>}{validadeParaIso(validadeDigitada) && <p className="text-[11px] font-medium text-emerald-600">Validade reconhecida. {perfil ? "As posições compatíveis estão destacadas em verde abaixo." : "Agora classifique a altura e o peso da caixa."}</p>}
          </section>
          <section id="classificacao-caixa" className="rounded-lg border border-border/70 bg-background/70 p-3">
            <div className="flex items-center justify-between gap-2"><label className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">3. Classificação da caixa</label>{perfil && <span className="text-[10px] font-semibold text-success">Memorizada</span>}</div>
            {sku && !perfil ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-muted-foreground">Primeiro armazenamento deste SKU. Informe como é a caixa recebida.</p>
                <div><p className="mb-1.5 text-[10px] font-semibold text-muted-foreground">ALTURA</p><div className="grid grid-cols-2 gap-2">{(["alta", "baixa"] as const).map((opcao) => <button key={opcao} type="button" onClick={() => setAltura(opcao)} className={cn("rounded-lg border px-3 py-3 text-sm font-semibold capitalize", altura === opcao ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent")}>{opcao === "alta" ? <ArrowUp className="mx-auto mb-1 size-5" /> : <ArrowDown className="mx-auto mb-1 size-5" />}{opcao}</button>)}</div></div>
                <div><p className="mb-1.5 text-[10px] font-semibold text-muted-foreground">PESO</p><div className="grid grid-cols-2 gap-2">{(["pesada", "leve"] as const).map((opcao) => <button key={opcao} type="button" onClick={() => setPeso(opcao)} className={cn("rounded-lg border px-3 py-3 text-sm font-semibold capitalize", peso === opcao ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent")}>{opcao === "pesada" ? <Weight className="mx-auto mb-1 size-5" /> : <Package className="mx-auto mb-1 size-5" />}{opcao}</button>)}</div></div>
                <Button type="button" className="w-full" onClick={() => void confirmarPerfil()} disabled={!altura || !peso || salvandoPerfil}>{salvandoPerfil ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Salvar memória</Button>
              </div>
            ) : perfil ? (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2"><div className="rounded-lg bg-primary/5 p-3"><p className="text-[9px] font-bold uppercase text-muted-foreground">Altura</p><p className="mt-1 text-sm font-bold capitalize">{perfil.altura}</p></div><div className="rounded-lg bg-primary/5 p-3"><p className="text-[9px] font-bold uppercase text-muted-foreground">Peso</p><p className="mt-1 text-sm font-bold capitalize">{perfil.peso}</p></div></div>
                <Button type="button" variant="outline" size="sm" onClick={() => { setAltura(perfil.altura); setPeso(perfil.peso); setPerfil(null); }}>Corrigir classificação</Button>
                {!perfil && null}
              </div>
            ) : <p className="mt-3 text-xs text-muted-foreground">A classificação aparecerá após identificar o produto.</p>}
          </section>
        </div>
      </header>

      <section id="mapa-sugestoes" className="overflow-hidden rounded-xl border border-border bg-card scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div><h3 className="text-sm font-bold">Mapa de sugestões</h3><p className="text-[10px] text-muted-foreground">Cada posição está dividida em frente (espaços 1–3) e trás (espaços 4–6).</p></div>
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground"><span className="size-2.5 animate-pulse rounded-sm bg-emerald-500" /> Sugestões priorizadas por peso</div>
        </div>
        {carregando || carregandoPerfis ? <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Preparando mapa e memória...</div> : !racks.length ? <p className="p-8 text-center text-xs text-muted-foreground">Nenhuma posição disponível no Porta-Palete.</p> : (
          <div className="space-y-5 p-3 sm:p-4">
            {racks.map((rack) => (
              <section key={rack.nome} className="space-y-2">
                <div className="flex items-center justify-between"><h4 className="font-mono text-xs font-extrabold">RACK {rack.nome}</h4><span className="text-[10px] text-muted-foreground">{rack.posicoes.size} posições</span></div>
                <div className="overflow-x-auto">
                  <div className="min-w-max space-y-2">
                    {rack.linhas.map((nivel) => (
                      <div key={nivel} className="flex items-center gap-2">
                        <span className="w-12 shrink-0 text-center text-[9px] font-bold text-muted-foreground">NÍVEL {nivel}</span>
                        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${rack.colunas.length}, minmax(150px, 1fr))` }}>
                          {rack.colunas.map((coluna) => {
                            const pos = [...rack.posicoes.entries()].find(([, lista]) => lista[0]?.linha === nivel && lista[0]?.coluna === coluna);
                            if (!pos) return <div key={coluna} className="h-24 w-[150px]" />;
                            const endereco = pos[0];
                            const lista = pos[1];
                            return <div key={endereco} className="w-[150px] rounded-md border border-border/70 bg-background p-2">
                              <p className="mb-1 text-center font-mono text-[10px] font-bold">{endereco}</p>
                              {(["frente", "tras"] as const).map((linha) => {
                                const slots = slotsDaLinha(linha);
                                const caixas = lista.filter((item) => slots.includes(item.slot) && item.sku.trim() && !estaRetirada(item.status));
                                const candidato = candidatos.find((item) => item.endereco === endereco && item.linha === linha);
                                const selecionado = destino?.endereco === endereco && destino.linha === linha;
                                const ocupacao = caixas.reduce((soma, caixa) => soma + (perfis[caixa.sku.trim()] ? unidadesDaAltura(perfis[caixa.sku.trim()]!.altura) : 0), 0);
                                const desconhecidas = caixas.filter((caixa) => !perfis[caixa.sku.trim()]).length;
                                return <button key={linha} type="button" disabled={!candidato || !perfil} onClick={() => selecionarDestino(endereco, linha)} className={cn("mb-1 w-full rounded border px-2 py-1.5 text-left transition-all", candidato ? "animate-pulse border-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/20" : "border-border/70 bg-muted/30", selecionado && "ring-2 ring-primary")}>
                                  <span className="flex items-center justify-between text-[9px] font-bold uppercase"><span>{linha === "frente" ? "Frente · 1–3" : "Trás · 4–6"}</span><span>{ocupacao.toLocaleString("pt-BR")}/3</span></span>
                                  <span className="mt-1 flex gap-1">{slots.map((slot) => { const caixa = lista.find((item) => item.slot === slot); return <i key={slot} className={cn("h-2 flex-1 rounded-sm", caixa?.sku && !estaRetirada(caixa.status) ? "bg-slate-500" : "bg-emerald-500/20")} />; })}</span>
                                  {desconhecidas > 0 && <span className="mt-1 block text-[8px] text-amber-600">{desconhecidas} sem classificação</span>}
                                </button>;
                              })}
                            </div>;
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}
        <div className="border-t border-border bg-muted/20 px-4 py-3">
          {destino && perfil ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs"><p className="font-bold">Destino selecionado: {destino.endereco} · {destino.linha === "frente" ? "Frente" : "Trás"}</p><p className="text-muted-foreground">Próximo espaço livre: caixa {slotDestino?.slot ?? "—"} · caixa {sku} · validade {validadeDigitada || "pendente"}</p></div>
              <Button type="button" onClick={confirmarAlocacao} disabled={!campoPronto || alocando}>{alocando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirmar alocação</Button>
            </div>
          ) : <p className="text-[10px] text-muted-foreground">{!sku ? "Bipe um SKU para calcular os endereços compatíveis." : !perfil ? "Classifique e salve a embalagem para liberar as sugestões." : "Selecione uma das linhas destacadas em verde."}</p>}
        </div>
      </section>
      {skusSemPerfil.length > 0 && (
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex items-start justify-between gap-3">
            <div><h3 className="text-xs font-bold">Caixas existentes sem classificação</h3><p className="mt-1 text-[10px] text-muted-foreground">Classifique os SKUs que já estavam no porta-palete para liberar o cálculo correto das linhas onde eles estão guardados.</p></div>
            <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-700">{skusSemPerfil.length} pendentes</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {skusSemPerfil.slice(0, 18).map((codigo) => (
              <button key={codigo} type="button" onClick={() => { setSku(codigo); setSkuDigitado(codigo); setPerfil(null); setAltura(null); setPeso(null); setValidadeDigitada(""); setDestino(null); }} className="rounded-md border border-amber-500/30 bg-background px-2 py-1.5 font-mono text-[10px] font-semibold hover:bg-amber-500/10">{codigo} · Classificar</button>
            ))}
            {skusSemPerfil.length > 18 && <span className="self-center text-[10px] text-muted-foreground">+{skusSemPerfil.length - 18} outros</span>}
          </div>
        </section>
      )}
      <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-[10px] text-muted-foreground"><AlertCircle className="mt-0.5 size-4 shrink-0" /><p>A capacidade de cada linha usa a regra inicial: baixa = 1 unidade; alta = 1,5; limite = 3. Cabem 3 baixas, 1 alta + 2 baixas ou 2 altas. Caixas pesadas priorizam níveis inferiores e leves, superiores. Classifique os SKUs antigos sem memória para liberar suas linhas.</p></div>
    </div>
  );
}
