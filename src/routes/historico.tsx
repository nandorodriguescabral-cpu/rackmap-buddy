import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Filter, History, MapPin, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { enderecoCompleto, useApp } from "@/lib/store";
import { enderecoCurto, enderecoLongo, rotuloRua } from "@/lib/endereco";
import { skusDaPosicao } from "@/lib/sku";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/historico")({
  head: () => ({
    meta: [
      { title: "Histórico de endereçamento — ROCCO" },
      {
        name: "description",
        content:
          "Trilha completa de endereçamentos, relocações, edições e reversões por SKU, com filtros e detalhe individual.",
      },
      { property: "og:title", content: "Histórico de endereçamento — ROCCO" },
      { property: "og:description", content: "Cada alteração de SKU registrada individualmente, com reversão auditável." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Historico,
});

type Registro = {
  id: string;
  tipo: string;
  acao: string;
  sku: string | null;
  de: string | null;
  para: string | null;
  usuario: string;
  detalhes: Record<string, unknown>;
  criadoEm: string;
  textoBusca: string;
};

type TipoFiltro = "todos" | "enderecamento" | "relocacao" | "edicao" | "reversao" | "porta_palete";

const TAMANHO_PAGINA = 50;

const fmtData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
const fmtHora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmt = (iso: string) => `${fmtData(iso)} — ${fmtHora(iso)}`;

/** Classifica o registro nas 4 categorias visíveis ao operador. */
function categoria(r: Registro): Exclude<TipoFiltro, "todos"> {
  if (r.tipo === "porta_palete") return "porta_palete";
  const a = (r.acao || "").toUpperCase();
  if (r.tipo === "reversao" || a.includes("REVERS")) return "reversao";
  if (a.includes("CORREÇÃO") || a.includes("CORRECAO") || a.includes("EDIÇÃO")) return "edicao";
  if (a.includes("RELOCA") || a.includes("REALOCA") || (r.de && r.para)) return "relocacao";
  return "enderecamento";
}

const rotuloCategoria: Record<Exclude<TipoFiltro, "todos">, string> = {
  enderecamento: "Endereçamento",
  relocacao: "Relocação",
  edicao: "Edição",
  reversao: "Reversão",
  porta_palete: "Porta-Palete",
};

function Historico() {
  // Assina somente os dados realmente usados por esta tela.
  // Evita renderizações causadas por estados globais sem relação com o histórico
  // (sincronização, fila pendente, seleção de posição etc.).
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const posicoes = useApp((s) => s.posicoes);
  const produtos = useApp((s) => s.produtos);
  const materiais = useApp((s) => s.materiais);
  const moverSku = useApp((s) => s.moverSku);
  const versoes = useApp((s) => s.versoes);
  const quantidadeAlteracoesPendentes = useApp((s) => s.alteracoes.length);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [temMais, setTemMais] = useState(false);
  const cursorHistorico = useRef<{ id: string; created_at: string } | null>(null);
  const buscandoHistorico = useRef(false);

  // filtros combináveis
  const [termo, setTermo] = useState("");
  const [tipo, setTipo] = useState<TipoFiltro>("todos");
  const [usuario, setUsuario] = useState("");
  const [rua, setRua] = useState("");
  const [rack, setRack] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [maisFiltros, setMaisFiltros] = useState(false);

  const [detalhe, setDetalhe] = useState<Registro | null>(null);
  const [reverter, setReverter] = useState<Registro | null>(null);
  const [verVersoes, setVerVersoes] = useState(false);
  const [versaoAberta, setVersaoAberta] = useState<string | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  /**
   * Busca somente uma página. O cursor composto evita baixar o histórico inteiro
   * e mantém a paginação estável mesmo quando novos eventos são inseridos.
   */
  const buscarRegistros = async (reiniciar = true) => {
    if (buscandoHistorico.current) return;
    buscandoHistorico.current = true;

    if (reiniciar) {
      setCarregando(true);
      cursorHistorico.current = null;
    } else {
      setCarregandoMais(true);
    }

    try {
      let consulta = supabase
        .from("historico")
        .select("id,tipo,acao,sku,de_valor,para_valor,usuario_nome,detalhes,created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(TAMANHO_PAGINA + 1);

      const cursor = reiniciar ? null : cursorHistorico.current;
      if (cursor) {
        consulta = consulta.or(
          `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
        );
      }

      const { data, error } = await consulta;
      if (error) {
        toast.error("Não consegui carregar o histórico central");
        return;
      }

      const pagina = (data ?? []).slice(0, TAMANHO_PAGINA);
      const novos: Registro[] = pagina.map((r) => {
        const detalhes = (r.detalhes ?? {}) as Record<string, unknown>;
        return {
          id: r.id,
          tipo: r.tipo,
          acao: r.acao,
          sku: r.sku,
          de: r.de_valor,
          para: r.para_valor,
          usuario: r.usuario_nome,
          detalhes,
          criadoEm: r.created_at,
          // Indexa os campos uma vez; a busca não precisa serializar JSON a cada tecla.
          textoBusca: [
            r.sku ?? "",
            String(detalhes["codigoAnterior"] ?? ""),
            String(detalhes["codigoNovo"] ?? ""),
            r.de_valor ?? "",
            r.para_valor ?? "",
            r.acao ?? "",
            JSON.stringify(detalhes),
          ].join(" ").toLowerCase(),
        };
      });

      if (pagina.length) {
        const ultimo = pagina[pagina.length - 1]!;
        cursorHistorico.current = { id: ultimo.id, created_at: ultimo.created_at };
      }
      setTemMais((data?.length ?? 0) > TAMANHO_PAGINA);
      if (reiniciar) setRegistros(novos);
      else setRegistros((anteriores) => [...anteriores, ...novos]);
    } finally {
      buscandoHistorico.current = false;
      setCarregando(false);
      setCarregandoMais(false);
    }
  };

  useEffect(() => {
    void buscarRegistros();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Descrição do SKU (Base Geral / materiais). */
  const descricoes = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of produtos) if (p.descricao) m.set(p.codigo, p.descricao);
    for (const x of materiais) if (x.descricao) m.set(x.sku, x.descricao);
    return m;
  }, [produtos, materiais]);

  /** Endereço textual (como gravado na auditoria) → posição atual do mapa. */
  const porEndereco = useMemo(() => {
    const m = new Map<string, (typeof posicoes)[number]>();
    for (const p of posicoes) m.set(enderecoCompleto(p), p);
    return m;
  }, [posicoes]);

  /** Onde o SKU está AGORA (pode estar em mais de um endereço). */
  const atuaisDoSku = (sku: string | null) =>
    sku ? posicoes.filter((p) => skusDaPosicao(p.codigo).includes(sku)) : [];

  const responsavelRegistro = (r: Registro) => String(r.detalhes["responsavelAlteracao"] || r.usuario || "");
  const usuarios = useMemo(
    () => [...new Set(registros.map(responsavelRegistro).filter(Boolean))].sort(),
    [registros],
  );
  const ruas = useMemo(
    () => [...new Set(posicoes.map((p) => p.estacao).filter(Boolean))].sort(),
    [posicoes],
  );

  const filtrados = useMemo(() => {
    const t = termo.trim().toLowerCase();
    const dDe = de ? new Date(`${de}T00:00:00`).getTime() : null;
    const dAte = ate ? new Date(`${ate}T23:59:59`).getTime() : null;
    return registros.filter((r) => {
      if (tipo !== "todos" && categoria(r) !== tipo) return false;
      if (usuario && responsavelRegistro(r) !== usuario) return false;
      const texto = `${r.textoBusca} ${descricoes.get(r.sku ?? "") ?? ""}`;
      if (t && !texto.includes(t)) return false;
      if (rua) {
        const alvo = rotuloRua(rua).toLowerCase();
        if (!`${r.de ?? ""} ${r.para ?? ""} ${String(r.detalhes["endereco"] ?? "")}`.toLowerCase().includes(alvo)) return false;
      }
      if (rack) {
        const re = new RegExp(`rack\\s*0*${rack}\\b`, "i");
        if (!re.test(r.textoBusca)) return false;
      }
      const ts = new Date(r.criadoEm).getTime();
      if (dDe && ts < dDe) return false;
      if (dAte && ts > dAte) return false;
      return true;
    });
  }, [registros, tipo, usuario, termo, rua, rack, de, ate, descricoes]);

  const confirmarReversao = () => {
    const r = reverter;
    setReverter(null);
    if (!r?.sku) return;
    const origem = r.para ? (porEndereco.get(r.para) ?? null) : null;
    const destino = r.de ? (porEndereco.get(r.de) ?? null) : null;
    if (!origem && !destino) {
      toast.error("Não consegui localizar os endereços desta alteração no mapa atual.");
      return;
    }
    const ok = moverSku(r.sku, origem?.id ?? null, destino?.id ?? null, "reversao");
    if (!ok) {
      toast.error("O endereço de destino já está cheio (máx. 2 SKUs).");
      return;
    }
    toast.success(`↩️ Reversão registrada — SKU ${r.sku}`);
    // a reversão é um NOVO evento: o histórico original permanece
    setTimeout(() => void buscarRegistros(), 800);
  };

  const limparFiltros = () => {
    setTermo("");
    setTipo("todos");
    setUsuario("");
    setRua("");
    setRack("");
    setDe("");
    setAte("");
  };

  return (
    <AppShell title="Histórico">
      {quantidadeAlteracoesPendentes > 0 && (
        <div className="mb-3 rounded-xl border border-primary/50 bg-primary/10 p-3">
          <p className="text-sm font-semibold">{quantidadeAlteracoesPendentes} alterações pendentes de exportação</p>
        </div>
      )}

      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar por SKU, descrição ou endereço..."
          className="h-11 pl-9"
        />
      </div>

      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["todos", "Todos"],
            ["enderecamento", "Endereçamento"],
            ["relocacao", "Relocação"],
            ["edicao", "Edição"],
            ["reversao", "Reversão"],
            ["porta_palete", "Porta-Palete"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setTipo(v)}
            className={cn(
              "shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-semibold",
              tipo === v ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => setMaisFiltros((v) => !v)}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold",
            maisFiltros ? "border-primary bg-primary text-primary-foreground" : "bg-card",
          )}
        >
          <Filter className="size-3" /> Filtros
        </button>
      </div>

      {maisFiltros && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-3">
          <label className="text-[10px] font-bold text-muted-foreground uppercase">
            Usuário
            <select
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal"
            >
              <option value="">Todos</option>
              {usuarios.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-bold text-muted-foreground uppercase">
            Rua
            <select
              value={rua}
              onChange={(e) => setRua(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal"
            >
              <option value="">Todas</option>
              {ruas.map((r) => (
                <option key={r} value={r}>
                  {rotuloRua(r)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-bold text-muted-foreground uppercase">
            Rack
            <Input
              value={rack}
              inputMode="numeric"
              onChange={(e) => setRack(e.target.value.replace(/\D/g, ""))}
              placeholder="ex.: 18"
              className="mt-1 h-9 font-normal"
            />
          </label>
          <div />
          <label className="text-[10px] font-bold text-muted-foreground uppercase">
            De
            <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="mt-1 h-9 font-normal" />
          </label>
          <label className="text-[10px] font-bold text-muted-foreground uppercase">
            Até
            <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="mt-1 h-9 font-normal" />
          </label>
          <Button variant="secondary" size="sm" className="col-span-2" onClick={limparFiltros}>
            Limpar filtros
          </Button>
        </div>
      )}

      <p className="mt-3 text-[11px] text-muted-foreground uppercase">
        {carregando
          ? "Carregando..."
          : `${filtrados.length} alteração(ões) encontradas · ${registros.length} carregadas`}
      </p>

      <ul className="mt-2 space-y-2">
        {filtrados.map((r) => {
          const cat = categoria(r);
          return (
            <li key={r.id}>
              <button
                onClick={() => setDetalhe(r)}
                className="w-full rounded-xl border border-border bg-card p-3 text-left hover:bg-accent/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-base font-bold tracking-wider">{r.sku ?? "—"}</span>
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                      cat === "reversao"
                        ? "bg-warning/20 text-warning"
                        : cat === "relocacao"
                          ? "bg-primary/15 text-primary"
                          : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {rotuloCategoria[cat]}
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground">{r.acao}</p>
                {r.acao.toLowerCase().includes("retirada em caixas fechadas") && Number(r.detalhes["quantidadeUnidades"]) > 0 && (
                  <p className="mt-1 text-xs font-semibold text-destructive">
                    {responsavelRegistro(r) || "Colaborador"} retirou {Number(r.detalhes["quantidadeUnidades"]).toLocaleString("pt-BR")} un. da posição {String(r.detalhes["endereco"] ?? r.de ?? "—")} (1 caixa).
                  </p>
                )}
                {r.tipo === "porta_palete" && Number(r.detalhes["unidadesPorCaixa"]) > 0 && !r.acao.toLowerCase().includes("retirada em caixas fechadas") && (
                  <p className="mt-1 text-[10px] text-muted-foreground">Conteúdo da caixa: {Number(r.detalhes["unidadesPorCaixa"]).toLocaleString("pt-BR")} unidades</p>
                )}
                {descricoes.get(r.sku ?? "") && (
                  <p className="truncate text-[11px] text-muted-foreground">
                    {descricoes.get(r.sku ?? "")}
                  </p>
                )}
                {r.detalhes["endereco"] ? (
                  <p className="mt-1 text-[11px] font-semibold">
                    {String(r.detalhes["endereco"])} · espaço {String(r.detalhes["slot"] ?? "—")}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] font-semibold">
                    <span className="text-muted-foreground">{r.de ?? "sem endereço"}</span>
                    {" → "}
                    <span>{r.para ?? "sem endereço"}</span>
                  </p>
                )}
                {r.detalhes["codigoAnterior"] !== undefined && r.detalhes["codigoAnterior"] !== r.detalhes["codigoNovo"] && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Código: {String(r.detalhes["codigoAnterior"] || "espaço vazio")} → {String(r.detalhes["codigoNovo"] || "espaço vazio")}
                  </p>
                )}
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {fmt(r.criadoEm)} · Por {responsavelRegistro(r) || "—"}
                </p>
              </button>
            </li>
          );
        })}
        {!carregando && !filtrados.length && (
          <li className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            {temMais
              ? "Nenhuma alteração encontrada entre os registros carregados. Carregue mais para pesquisar eventos antigos."
              : "Nenhuma alteração encontrada com esses filtros."}
          </li>
        )}
      </ul>

      {temMais && (
        <div className="mt-3 flex justify-center">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => void buscarRegistros(false)}
            disabled={carregando || carregandoMais}
          >
            {carregandoMais ? "Carregando registros..." : "Carregar mais registros antigos"}
          </Button>
        </div>
      )}

      {/* ---------- Versões exportadas (mantido) ---------- */}
      <div className="mt-6">
        <button
          onClick={() => setVerVersoes((v) => !v)}
          className="flex w-full items-center justify-between rounded-xl border border-border bg-card p-3 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <History className="size-4" /> Versões exportadas ({versoes.length})
          </span>
          <ChevronDown className={cn("size-4 transition", verVersoes && "rotate-180")} />
        </button>
        {verVersoes && (
          <ul className="mt-2 space-y-2">
            {versoes.map((v) => (
              <li key={v.id} className="rounded-xl border border-border bg-card">
                <button
                  onClick={() => setVersaoAberta(versaoAberta === v.id ? null : v.id)}
                  className="flex w-full items-center justify-between gap-2 p-3 text-left"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      Versão {String(v.numero).padStart(3, "0")} · {v.quantidadeAlteracoes} alterações
                    </p>
                    <p className="text-[11px] text-muted-foreground">{fmt(v.dataHora)}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{v.nomeArquivo}</p>
                  </div>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                </button>
                {versaoAberta === v.id && (
                  <ul className="space-y-1 border-t border-border p-3">
                    {v.alteracoes.map((a) => (
                      <li key={a.id} className="font-mono text-xs">
                        {a.codigo}: {a.de ?? "sem endereço"} → {a.para ?? "sem endereço"}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
            {!versoes.length && (
              <li className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                Nenhuma versão exportada ainda.
              </li>
            )}
          </ul>
        )}
      </div>

      {/* ---------- Detalhe individual ---------- */}
      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-mono text-xl">SKU {detalhe?.sku ?? "—"}</DialogTitle>
          </DialogHeader>
          {detalhe && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                {descricoes.get(detalhe.sku ?? "") || "Produto sem descrição na Base Geral"}
              </p>
              <p className="text-xs font-semibold">{detalhe.acao}</p>

              <div className="rounded-lg border border-border p-3">
                {detalhe.detalhes["endereco"] ? (
                  <>
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Posição / espaço</p>
                    <p className="font-semibold">{String(detalhe.detalhes["endereco"])} · espaço {String(detalhe.detalhes["slot"] ?? "—")}</p>
                    <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">Código antes</p>
                    <p className="font-semibold">{String(detalhe.detalhes["codigoAnterior"] || "espaço vazio")}</p>
                    <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">Código depois</p>
                    <p className="font-semibold">{String(detalhe.detalhes["codigoNovo"] || "espaço vazio")}</p>
                    {detalhe.detalhes["statusAnterior"] !== detalhe.detalhes["statusNovo"] && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Status: {String(detalhe.detalhes["statusAnterior"] || "—")} → {String(detalhe.detalhes["statusNovo"] || "—")}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Antes</p>
                    <p className="font-semibold">{detalhe.de ?? "sem endereço"}</p>
                    <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase">Depois</p>
                    <p className="font-semibold">{detalhe.para ?? "sem endereço"}</p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <p>
                  <span className="text-muted-foreground">Data</span>
                  <br />
                  <span className="font-semibold">{fmtData(detalhe.criadoEm)}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Horário</span>
                  <br />
                  <span className="font-semibold">{fmtHora(detalhe.criadoEm)}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Responsável pela ação</span>
                  <br />
                  <span className="font-semibold">{responsavelRegistro(detalhe) || "—"}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Operação</span>
                  <br />
                  <span className="font-semibold">{rotuloCategoria[categoria(detalhe)]}</span>
                </p>
              </div>

              {detalhe.tipo !== "porta_palete" && detalhe.acao !== "CORREÇÃO DE CÓDIGO" && (
                <div className="rounded-lg border border-primary/40 bg-primary/5 p-3">
                  <p className="text-[10px] font-bold text-primary uppercase">Endereço atual do SKU</p>
                  {atuaisDoSku(detalhe.sku).length ? (
                    <ul className="mt-1 space-y-1">
                      {atuaisDoSku(detalhe.sku).map((p) => (
                        <li key={p.id} className="flex items-start gap-1 text-xs">
                          <MapPin className="mt-0.5 size-3 shrink-0" />
                          <span>
                            <span className="font-mono font-bold">{enderecoCurto(p)}</span>
                            <br />
                            <span className="text-muted-foreground">{enderecoLongo(p)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">SKU sem endereço na Linha de Separação.</p>
                  )}
                </div>
              )}

              {detalhe.tipo !== "porta_palete" && (
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    const r = detalhe;
                    setDetalhe(null);
                    setReverter(r);
                  }}
                >
                  <RotateCcw className="size-4" /> REVERTER ENDEREÇAMENTO
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ---------- Confirmação de reversão ---------- */}
      <AlertDialog open={!!reverter} onOpenChange={(o) => !o && setReverter(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reverter alteração do SKU {reverter?.sku}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                <p>
                  <span className="text-[11px] uppercase">Endereço atual</span>
                  <br />
                  <span className="font-semibold text-foreground">{reverter?.para ?? "sem endereço"}</span>
                </p>
                <p>
                  <span className="text-[11px] uppercase">Restaurar para</span>
                  <br />
                  <span className="font-semibold text-foreground">{reverter?.de ?? "sem endereço"}</span>
                </p>
                <p className="text-xs">
                  O histórico original é preservado: a reversão cria um novo evento.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>CANCELAR</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarReversao}>REVERTER</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
