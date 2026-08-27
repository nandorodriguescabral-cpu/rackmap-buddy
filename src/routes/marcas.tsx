import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Sparkles, Tags, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeloMarca } from "@/components/SeloMarca";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  SELO_DESCONHECIDO,
  carregarMarcas,
  classificarComIA,
  gravarClassificacoes,
  type Classificacao,
  type Marca,
} from "@/lib/marcas";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/marcas")({
  head: () => ({
    meta: [
      { title: "Marcas e linhas — RackMap Buddy" },
      {
        name: "description",
        content:
          "Configure marcas, palavras-chave e revise a identificação automática de linha dos produtos por SKU.",
      },
      { property: "og:title", content: "Marcas e linhas — RackMap Buddy" },
      { property: "og:description", content: "Regras configuráveis e revisão da classificação de marcas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Marcas,
});

function Marcas() {
  const { pronto, carregar, materiais, marcas, selos, classificando, sincronizarMarcas } = useApp();
  const admin = useAuth((s) => s.admin);
  const [lista, setLista] = useState<Marca[]>([]);
  const [novo, setNovo] = useState({ nome: "", selo: "", palavras: "" });
  const [iaRodando, setIaRodando] = useState(false);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => setLista(marcas), [marcas]);

  const descricoes = useMemo(() => new Map(materiais.map((m) => [m.sku, m.descricao])), [materiais]);

  const naoIdentificados = useMemo(
    () => materiais.filter((m) => (selos[m.sku]?.selo ?? SELO_DESCONHECIDO) === SELO_DESCONHECIDO),
    [materiais, selos],
  );

  const revisao = useMemo(
    () =>
      Object.values(selos).filter(
        (c) => c.selo !== SELO_DESCONHECIDO && c.confianca !== "alta" && !c.revisado,
      ),
    [selos],
  );

  const salvarMarca = async (m: Marca) => {
    const { error } = await supabase
      .from("marcas")
      .update({ nome: m.nome, selo: m.selo, palavras: m.palavras, prioridade: m.prioridade, ativa: m.ativa })
      .eq("id", m.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await carregarMarcas();
    await sincronizarMarcas();
    toast.success("Marca atualizada");
  };

  const criarMarca = async () => {
    if (!novo.nome || !novo.selo) {
      toast.error("Informe nome e selo");
      return;
    }
    const { error } = await supabase.from("marcas").insert({
      nome: novo.nome,
      selo: novo.selo.slice(0, 2).toUpperCase(),
      palavras: novo.palavras.split(",").map((p) => p.trim()).filter(Boolean),
      prioridade: 100,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setNovo({ nome: "", selo: "", palavras: "" });
    await sincronizarMarcas();
    toast.success("Marca criada");
  };

  const revisar = async (c: Classificacao, acao: "confirmar" | "ignorar" | { selo: string }) => {
    let atualizada: Classificacao;
    if (acao === "confirmar") atualizada = { ...c, revisado: true, confianca: "alta", metodo: "manual" };
    else if (acao === "ignorar")
      atualizada = { ...c, marcaId: null, nome: "", selo: SELO_DESCONHECIDO, revisado: true, metodo: "manual" };
    else {
      const marca = lista.find((m) => m.selo === acao.selo);
      if (!marca) return;
      atualizada = {
        ...c,
        marcaId: marca.id,
        nome: marca.nome,
        selo: marca.selo,
        confianca: "alta",
        metodo: "manual",
        revisado: true,
      };
    }
    try {
      await gravarClassificacoes([atualizada]);
      await sincronizarMarcas();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao salvar");
    }
  };

  const rodarIA = async () => {
    setIaRodando(true);
    try {
      const feitas = await classificarComIA(naoIdentificados, lista);
      await sincronizarMarcas();
      toast.success(`${feitas.length} produto(s) classificado(s) pela inteligência artificial`);
    } catch {
      toast.error("Não consegui usar a classificação externa agora — o sistema segue funcionando.");
    } finally {
      setIaRodando(false);
    }
  };

  return (
    <AppShell title="Marcas / Linhas">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Produtos", materiais.length],
          ["Classificados", materiais.length - naoIdentificados.length],
          ["Aguardando identificação", naoIdentificados.length],
          ["Em revisão", revisao.length],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{k}</p>
            <p className="mt-1 text-2xl font-semibold">{Number(v).toLocaleString("pt-BR")}</p>
          </div>
        ))}
      </section>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={classificando} onClick={() => void sincronizarMarcas()}>
          {classificando ? <Loader2 className="size-4 animate-spin" /> : <Tags className="size-4" />}
          Reavaliar pelas regras
        </Button>
        <Button disabled={iaRodando || !naoIdentificados.length} onClick={rodarIA}>
          {iaRodando ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          Classificar com IA ({Math.min(naoIdentificados.length, 60)})
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        A classificação é secundária: bipagem, mapa, pesquisa e Porta-Palete nunca esperam por ela.
      </p>

      <section className="mt-5">
        <h2 className="text-[11px] font-semibold text-muted-foreground uppercase">Marcas configuradas</h2>
        <ul className="mt-2 space-y-2">
          {lista.map((m, i) => (
            <li key={m.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded border border-primary/40 bg-primary/10 text-xs font-bold text-primary">
                  {m.selo}
                </span>
                <Input
                  className="h-8 w-40"
                  value={m.nome}
                  disabled={!admin}
                  onChange={(e) =>
                    setLista(lista.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))
                  }
                />
                <Input
                  className="h-8 w-14"
                  value={m.selo}
                  disabled={!admin}
                  onChange={(e) =>
                    setLista(lista.map((x, j) => (j === i ? { ...x, selo: e.target.value } : x)))
                  }
                />
                <Input
                  className="h-8 w-20"
                  type="number"
                  value={m.prioridade}
                  disabled={!admin}
                  onChange={(e) =>
                    setLista(lista.map((x, j) => (j === i ? { ...x, prioridade: Number(e.target.value) } : x)))
                  }
                />
                <button
                  disabled={!admin}
                  onClick={() => setLista(lista.map((x, j) => (j === i ? { ...x, ativa: !x.ativa } : x)))}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold",
                    m.ativa ? "border-success/50 bg-success/10 text-success" : "border-border bg-muted",
                  )}
                >
                  {m.ativa ? "Ativa" : "Inativa"}
                </button>
                {admin && (
                  <Button size="sm" variant="secondary" onClick={() => salvarMarca(m)}>
                    Salvar
                  </Button>
                )}
              </div>
              <Input
                className="mt-2 h-8 text-xs"
                value={m.palavras.join(", ")}
                disabled={!admin}
                placeholder="palavras-chave separadas por vírgula"
                onChange={(e) =>
                  setLista(
                    lista.map((x, j) =>
                      j === i ? { ...x, palavras: e.target.value.split(",").map((p) => p.trim()) } : x,
                    ),
                  )
                }
              />
            </li>
          ))}
        </ul>

        {admin && (
          <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-dashed border-border p-3">
            <Input
              className="h-9 w-40"
              placeholder="Nova marca"
              value={novo.nome}
              onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
            />
            <Input
              className="h-9 w-16"
              placeholder="Selo"
              value={novo.selo}
              onChange={(e) => setNovo({ ...novo, selo: e.target.value })}
            />
            <Input
              className="h-9 flex-1"
              placeholder="palavras-chave, separadas por vírgula"
              value={novo.palavras}
              onChange={(e) => setNovo({ ...novo, palavras: e.target.value })}
            />
            <Button onClick={criarMarca}>Adicionar</Button>
          </div>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-[11px] font-semibold text-muted-foreground uppercase">
          Revisão de classificação ({revisao.length})
        </h2>
        <ul className="mt-2 space-y-2">
          {revisao.slice(0, 100).map((c) => (
            <li key={c.sku} className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center gap-2">
                <SeloMarca info={c} />
                <span className="font-mono text-sm font-bold">{c.sku}</span>
                <span className="text-[11px] text-muted-foreground">
                  {c.nome} · {c.confianca} · {c.metodo}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{descricoes.get(c.sku) || c.descricao}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <Button size="sm" variant="secondary" onClick={() => revisar(c, "confirmar")}>
                  <Check className="size-3" /> Confirmar
                </Button>
                {lista
                  .filter((m) => m.ativa && m.selo !== c.selo)
                  .map((m) => (
                    <Button key={m.id} size="sm" variant="outline" onClick={() => revisar(c, { selo: m.selo })}>
                      {m.selo}
                    </Button>
                  ))}
                <Button size="sm" variant="ghost" onClick={() => revisar(c, "ignorar")}>
                  <X className="size-3" /> Ignorar
                </Button>
              </div>
            </li>
          ))}
          {!revisao.length && (
            <li className="text-xs text-muted-foreground">Nenhuma classificação aguardando revisão.</li>
          )}
        </ul>
      </section>
    </AppShell>
  );
}
