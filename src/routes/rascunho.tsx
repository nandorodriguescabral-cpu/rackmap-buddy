import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  Layers,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { enderecoCompleto, useApp } from "@/lib/store";
import { normalizarSku } from "@/lib/sku";
import { useSelecao } from "@/lib/selecao";
import {
  NOME_TIPO,
  aplicarRascunho,
  colunasPadrao,
  criarRascunho,
  enderecoPlanejado,
  linhasPadrao,
  listarRascunhos,
  rackVazio,
  removerRascunho,
  salvarRascunho,
  uid,
  type DadosRascunho,
  type ItemRascunho,
  type RackRascunho,
  type Rascunho,
  type TipoRack,
} from "@/lib/rascunho";

export const Route = createFileRoute("/rascunho")({
  head: () => ({
    meta: [
      { title: "Rascunho de reorganização — VD ROCCO" },
      {
        name: "description",
        content:
          "Planeje a reorganização física do estoque: monte racks, mova SKUs e compare Atual × Planejado antes de aplicar.",
      },
      { property: "og:title", content: "Rascunho de reorganização — VD ROCCO" },
      {
        property: "og:description",
        content: "Planejamento de endereçamento sem alterar o banco oficial até a aplicação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pagina,
});

const vazio: DadosRascunho = { racks: [], itens: [] };

function Pagina() {
  const { pronto, carregar, posicoes, materiais, definirCodigo } = useApp();
  const selecao = useSelecao();

  const [lista, setLista] = useState<Rascunho[]>([]);
  const [atualId, setAtualId] = useState<string>("");
  const [nome, setNome] = useState("Rascunho");
  const [dados, setDados] = useState<DadosRascunho>(vazio);
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [itemAtivo, setItemAtivo] = useState<string | null>(null);
  const [copia, setCopia] = useState<RackRascunho | null>(null);
  const [sku, setSku] = useState("");
  const skuRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const recarregar = useCallback(async () => {
    try {
      const r = await listarRascunhos();
      setLista(r);
      return r;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao ler os rascunhos");
      return [];
    }
  }, []);

  useEffect(() => {
    void recarregar().then((r) => {
      const aberto = r.find((x) => x.status === "aberto");
      if (aberto) {
        setAtualId(aberto.id);
        setNome(aberto.nome);
        setDados(aberto.dados);
      }
    });
  }, [recarregar]);

  const descPorSku = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of materiais) m.set(x.sku, x.descricao);
    return m;
  }, [materiais]);

  const posPorSku = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of posicoes) if (p.codigo) m.set(p.codigo, p.id);
    return m;
  }, [posicoes]);

  const idsOficiais = useMemo(() => new Set(posicoes.map((p) => p.id)), [posicoes]);

  const mudar = (fn: (d: DadosRascunho) => DadosRascunho) => {
    setDados((d) => fn(d));
    setSujo(true);
  };

  const abrir = (id: string) => {
    const r = lista.find((x) => x.id === id);
    if (!r) return;
    setAtualId(r.id);
    setNome(r.nome);
    setDados(r.dados);
    setSujo(false);
    setItemAtivo(null);
  };

  const novo = async () => {
    try {
      const r = await criarRascunho(`Rascunho ${new Date().toLocaleDateString("pt-BR")}`);
      await recarregar();
      setAtualId(r.id);
      setNome(r.nome);
      setDados(r.dados);
      setSujo(false);
      toast.success("Rascunho criado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao criar o rascunho");
    }
  };

  const salvar = async () => {
    if (!atualId) return;
    setSalvando(true);
    try {
      await salvarRascunho(atualId, nome, dados);
      setSujo(false);
      await recarregar();
      toast.success("Rascunho salvo");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  const cancelar = async () => {
    if (!atualId) return;
    try {
      await removerRascunho(atualId, nome);
      setAtualId("");
      setDados(vazio);
      setNome("Rascunho");
      await recarregar();
      toast.success("Rascunho cancelado — nenhum endereço oficial foi alterado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao cancelar");
    }
  };

  const aplicar = async () => {
    if (!atualId) return;
    try {
      await salvarRascunho(atualId, nome, dados);
      const r = await aplicarRascunho(
        { id: atualId, nome, status: "aberto", dados, usuarioNome: "", atualizadoEm: "" },
        {
          idsOficiais,
          definirCodigo: (posId, s) => {
            const res = definirCodigo(posId, s, { confirmarRealocacao: true });
            return { ok: res.ok, ...(res.msg ? { msg: res.msg } : {}) };
          },
        },
      );
      await recarregar();
      setAtualId("");
      setDados(vazio);
      setNome("Rascunho");
      toast.success(
        `Rascunho aplicado — ${r.oficiais} endereço(s) oficiais, ${r.somenteVd} somente VD ROCCO, ${r.ignorados} ignorado(s)`,
      );
      for (const m of r.mensagens.slice(0, 4)) toast.warning(m);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao aplicar");
    }
  };

  /* ---------------- itens ---------------- */

  const adicionarItens = (novos: { sku: string; descricao?: string; atual?: string | null; atualPosId?: string | null }[]) => {
    mudar((d) => {
      const existentes = new Set(d.itens.map((i) => i.sku));
      const add: ItemRascunho[] = [];
      for (const n of novos) {
        const s = normalizarSku(n.sku);
        if (!s || existentes.has(s)) continue;
        existentes.add(s);
        const posId = n.atualPosId ?? posPorSku.get(s) ?? null;
        const pos = posId ? posicoes.find((p) => p.id === posId) : undefined;
        add.push({
          id: uid(),
          sku: s,
          descricao: n.descricao || descPorSku.get(s) || "",
          atual: n.atual ?? (pos ? enderecoCompleto(pos) : null),
          atualPosId: posId,
          rackId: null,
          linha: null,
          coluna: null,
          slot: 1,
          caixas: 1,
          sincronizar: true,
        });
      }
      if (!add.length) return d;
      return { ...d, itens: [...d.itens, ...add] };
    });
  };

  const importarSelecao = () => {
    if (!selecao.itens.length) {
      toast.info("Nenhum produto selecionado na Pesquisa");
      return;
    }
    adicionarItens(selecao.itens);
    toast.success(`${selecao.itens.length} produto(s) copiado(s) para o rascunho`);
  };

  const addSku = () => {
    const s = normalizarSku(sku);
    if (!s) {
      toast.error("SKU inválido");
      return;
    }
    adicionarItens([{ sku: s }]);
    setSku("");
    skuRef.current?.focus();
  };


  const removerItem = (id: string) =>
    mudar((d) => ({ ...d, itens: d.itens.filter((i) => i.id !== id) }));

  const atualizarItem = (id: string, patch: Partial<ItemRascunho>) =>
    mudar((d) => ({ ...d, itens: d.itens.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  /* ---------------- racks ---------------- */

  const novoRack = (tipo: TipoRack) => {
    const r = rackVazio(tipo);
    mudar((d) => ({ ...d, racks: [...d.racks, { ...r, nome: `${NOME_TIPO[tipo]} ${d.racks.length + 1}` }] }));
  };

  const atualizarRack = (id: string, patch: Partial<RackRascunho>) =>
    mudar((d) => ({ ...d, racks: d.racks.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));

  const excluirRack = (id: string) =>
    mudar((d) => ({
      ...d,
      racks: d.racks.filter((r) => r.id !== id),
      itens: d.itens.map((i) => (i.rackId === id ? { ...i, rackId: null, linha: null, coluna: null } : i)),
    }));

  const colarRack = (comProdutos: boolean) => {
    if (!copia) return;
    const base = copia;
    const id = uid();
    mudar((d) => {
      const rack: RackRascunho = { ...base, id, nome: `${base.nome} (cópia)`, rack: String(Number(base.rack) + 1 || base.rack) };
      const itens = comProdutos
        ? [
            ...d.itens,
            ...d.itens
              .filter((i) => i.rackId === base.id)
              .map((i) => ({ ...i, id: uid(), rackId: id })),
          ]
        : d.itens;
      return { racks: [...d.racks, rack], itens };
    });
    toast.success(comProdutos ? "Rack colado com produtos" : "Estrutura do rack colada");
  };

  const posicionar = (rack: RackRascunho, linha: string, coluna: string, slot: number) => {
    if (!itemAtivo) {
      toast.info("Selecione antes um produto na lista ao lado");
      return;
    }
    atualizarItem(itemAtivo, { rackId: rack.id, linha, coluna, slot });

    setItemAtivo(null);
  };

  const itensDe = (rackId: string, linha: string, coluna: string, slot: number) =>
    dados.itens.filter(
      (i) => i.rackId === rackId && i.linha === linha && i.coluna === coluna && i.slot === slot,
    );

  const rackDe = (id: string | null) => dados.racks.find((r) => r.id === id) ?? null;

  const planejados = dados.itens.filter((i) => i.rackId && i.linha && i.coluna);

  return (
    <AppShell title="Rascunho de reorganização">
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={atualId} onValueChange={abrir}>
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Abrir rascunho salvo" />
              </SelectTrigger>
              <SelectContent>
                {lista.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome} {r.status !== "aberto" ? `· ${r.status}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={() => void novo()}>
              <Plus className="size-4" /> Novo rascunho
            </Button>
            {atualId && (
              <>
                <Input
                  value={nome}
                  onChange={(e) => {
                    setNome(e.target.value);
                    setSujo(true);
                  }}
                  className="w-56"
                  aria-label="Nome do rascunho"
                />
                <Button onClick={() => void salvar()} disabled={salvando}>
                  <Save className="size-4" /> Salvar
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="default" className="bg-success text-success-foreground hover:bg-success/90">
                      <Check className="size-4" /> Aplicar alterações
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Aplicar o rascunho?</AlertDialogTitle>
                      <AlertDialogDescription>
                        {planejados.length} produto(s) serão efetivados. Itens marcados como “Somente VD ROCCO” e racks
                        personalizados não alteram a planilha oficial — ficam apenas registrados na auditoria.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void aplicar()}>Aplicar</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" className="text-destructive">
                      <X className="size-4" /> Cancelar rascunho
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Cancelar este rascunho?</AlertDialogTitle>
                      <AlertDialogDescription>
                        O planejamento será descartado. Nenhum endereço oficial é alterado.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Voltar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void cancelar()}>Cancelar rascunho</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                {sujo && <span className="text-xs font-semibold text-warning">alterações não salvas</span>}
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            O rascunho é um planejamento: nada é gravado no banco oficial até você escolher “Aplicar alterações”.
          </p>
        </section>

        {!atualId ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Crie um novo rascunho ou abra um salvo para começar.
          </p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
            {/* PRODUTOS */}
            <section className="space-y-3 rounded-xl border border-border bg-card p-4">
              <h2 className="text-sm font-semibold tracking-wide uppercase">Produtos do rascunho</h2>
              <div className="flex gap-2">
                <Input
                  ref={skuRef}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addSku()}
                  placeholder="Bipar ou digitar SKU"
                  inputMode="numeric"
                  className="font-mono"
                />
                <Button variant="outline" onClick={addSku}>
                  <Plus className="size-4" />
                </Button>
              </div>
              <Button variant="secondary" className="w-full" onClick={importarSelecao}>
                Copiar seleção da Pesquisa ({selecao.itens.length})
              </Button>

              <ul className="space-y-2">
                {dados.itens.map((i) => {
                  const rack = rackDe(i.rackId);
                  return (
                    <li
                      key={i.id}
                      className={cn(
                        "rounded-lg border p-2 transition-colors",
                        itemAtivo === i.id ? "border-primary ring-2 ring-primary/30" : "border-border",
                      )}
                    >
                      <button
                        type="button"
                        className="w-full text-left"
                        onClick={() => setItemAtivo(itemAtivo === i.id ? null : i.id)}
                      >
                        <p className="font-mono text-sm font-bold">{i.sku}</p>
                        <p className="line-clamp-1 text-[11px] text-muted-foreground">{i.descricao || "—"}</p>
                        <p className="mt-1 text-[11px]">
                          <span className="text-muted-foreground">Atual:</span> {i.atual ?? "sem endereço"}
                        </p>
                        <p className="text-[11px]">
                          <span className="text-muted-foreground">Planejado:</span>{" "}
                          {rack && i.linha && i.coluna ? (
                            <span className="font-semibold text-primary">{enderecoPlanejado(rack, i)}</span>
                          ) : (
                            <span className="text-warning">toque em uma posição do rack</span>
                          )}
                        </p>
                      </button>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <Switch
                            checked={i.sincronizar}
                            onCheckedChange={(v) => atualizarItem(i.id, { sincronizar: v })}
                          />
                          {i.sincronizar ? "Sincronizar com planilha" : "Somente VD ROCCO"}
                        </label>
                        <div className="flex items-center gap-1">
                          {rack?.tipo === "porta_palete" && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6"
                                onClick={() => atualizarItem(i.id, { caixas: Math.max(1, i.caixas - 1) })}
                              >
                                −
                              </Button>
                              <span className="w-5 text-center font-semibold">{i.caixas}</span>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6"
                                onClick={() => atualizarItem(i.id, { caixas: i.caixas + 1 })}
                              >
                                +
                              </Button>
                            </div>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-6 text-destructive"
                            onClick={() => removerItem(i.id)}
                            aria-label="Remover do rascunho"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
                {!dados.itens.length && (
                  <li className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    Nenhum produto ainda. Bipe um SKU ou traga a seleção feita na Pesquisa.
                  </li>
                )}
              </ul>
            </section>

            {/* RACKS */}
            <div className="space-y-4">
              <section className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
                <span className="text-sm font-semibold">Novo rack:</span>
                {(["separacao", "porta_palete", "personalizado"] as TipoRack[]).map((t) => (
                  <Button key={t} size="sm" variant="outline" onClick={() => novoRack(t)}>
                    <Plus className="size-4" /> {NOME_TIPO[t]}
                  </Button>
                ))}
                {copia && (
                  <>
                    <span className="ml-auto text-xs text-muted-foreground">Copiado: {copia.nome}</span>
                    <Button size="sm" variant="secondary" onClick={() => colarRack(false)}>
                      <ClipboardPaste className="size-4" /> Colar estrutura
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => colarRack(true)}>
                      <ClipboardPaste className="size-4" /> Estrutura + produtos
                    </Button>
                  </>
                )}
              </section>

              {dados.racks.map((rack) => (
                <RackCard
                  key={rack.id}
                  rack={rack}
                  itensDe={itensDe}
                  onAtualizar={(p) => atualizarRack(rack.id, p)}
                  onExcluir={() => excluirRack(rack.id)}
                  onCopiar={() => {
                    setCopia(rack);
                    toast.success("Rack copiado");
                  }}
                  onPosicionar={posicionar}
                  aguardando={!!itemAtivo}
                />
              ))}

              {!dados.racks.length && (
                <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  Crie um rack de rascunho para montar a nova organização física.
                </p>
              )}

              {/* COMPARAÇÃO */}
              <section className="rounded-xl border border-border bg-card p-4">
                <h2 className="text-sm font-semibold tracking-wide uppercase">Atual × Planejado</h2>
                {planejados.length ? (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
                          <th className="py-1">SKU</th>
                          <th className="py-1">Atual</th>
                          <th className="py-1" />
                          <th className="py-1">Planejado</th>
                          <th className="py-1">Planilha</th>
                        </tr>
                      </thead>
                      <tbody>
                        {planejados.map((i) => {
                          const rack = rackDe(i.rackId)!;
                          return (
                            <tr key={i.id} className="border-t border-border">
                              <td className="py-1.5 font-mono font-semibold">{i.sku}</td>
                              <td className="py-1.5 text-muted-foreground">{i.atual ?? "sem endereço"}</td>
                              <td className="py-1.5">
                                <ArrowRight className="size-4 text-muted-foreground" />
                              </td>
                              <td className="py-1.5 font-semibold text-primary">{enderecoPlanejado(rack, i)}</td>
                              <td className="py-1.5">
                                <Badge variant={i.sincronizar && rack.tipo !== "personalizado" ? "default" : "secondary"}>
                                  {i.sincronizar && rack.tipo !== "personalizado" ? "Sincroniza" : "Somente VD ROCCO"}
                                </Badge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Nenhuma movimentação planejada ainda.</p>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function RackCard({
  rack,
  itensDe,
  onAtualizar,
  onExcluir,
  onCopiar,
  onPosicionar,
  aguardando,
}: {
  rack: RackRascunho;
  itensDe: (rackId: string, linha: string, coluna: string, slot: number) => ItemRascunho[];
  onAtualizar: (p: Partial<RackRascunho>) => void;
  onExcluir: () => void;
  onCopiar: () => void;
  onPosicionar: (rack: RackRascunho, linha: string, coluna: string, slot: number) => void;
  aguardando: boolean;
}) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Layers className="size-4 text-primary" />
        <Input
          value={rack.nome}
          onChange={(e) => onAtualizar({ nome: e.target.value })}
          className="h-8 w-44 font-semibold"
          aria-label="Nome do rack"
        />
        <Badge variant="secondary">{NOME_TIPO[rack.tipo]}</Badge>
        <Campo label="Rua" valor={rack.rua} onChange={(v) => onAtualizar({ rua: v })} />
        <Campo label="Rack" valor={rack.rack} onChange={(v) => onAtualizar({ rack: v })} />
        <Campo
          label="Linhas"
          valor={String(rack.linhas.length)}
          onChange={(v) => onAtualizar({ linhas: linhasPadrao(Math.min(20, Math.max(1, Number(v) || 1))) })}
        />
        <Campo
          label="Colunas"
          valor={String(rack.colunas.length)}
          onChange={(v) => onAtualizar({ colunas: colunasPadrao(Math.min(26, Math.max(1, Number(v) || 1))) })}
        />
        <Campo
          label="Espaços"
          valor={String(rack.slots)}
          onChange={(v) => onAtualizar({ slots: Math.min(12, Math.max(1, Number(v) || 1)) })}
        />
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={onCopiar}>
            <Copy className="size-4" /> Copiar
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={onExcluir}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </header>

      <div className="space-y-2 p-3">
        {rack.linhas.map((l) => (
          <div key={l} className="flex gap-2">
            <span className="w-6 shrink-0 pt-2 text-center text-xs font-semibold text-muted-foreground">{l}</span>
            <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${rack.colunas.length}, minmax(0,1fr))` }}>
              {rack.colunas.map((c) => (
                <div key={c} className="rounded-lg border border-border bg-background/60 p-1">
                  <p className="pb-1 text-center text-[10px] font-semibold text-muted-foreground">{c}</p>
                  <div className="space-y-1">
                    {Array.from({ length: rack.slots }, (_, k) => k + 1).map((slot) => {
                      const itens = itensDe(rack.id, l, c, slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => onPosicionar(rack, l, c, slot)}
                          className={cn(
                            "flex min-h-7 w-full items-center justify-center rounded border px-1 text-[11px] font-mono font-bold transition-colors",
                            itens.length
                              ? "border-success/60 bg-secondary"
                              : "border-dashed border-destructive/40 bg-background",
                            aguardando && "hover:border-primary hover:bg-primary/10",
                          )}
                        >
                          {itens.length ? itens.map((i) => i.sku).join(" ") : rack.slots > 1 ? slot : "—"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Campo({ label, valor, onChange }: { label: string; valor: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
      {label}
      <Input value={valor} onChange={(e) => onChange(e.target.value)} className="h-8 w-14 text-center" />
    </label>
  );
}
