/**
 * Caixas Fechadas — mapa visual do Porta-Palete alimentado pela planilha online.
 *
 * Fonte oficial: a planilha do Google. O banco central guarda um espelho para
 * abrir a tela instantaneamente e o IndexedDB garante o uso offline. Toda
 * alteração entra numa fila persistente reenviada quando a internet volta.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { sincronizarCaixas, gravarEspacosCaixas, type EspacoCaixa } from "./caixas.functions";

export type { EspacoCaixa };

const K_CACHE = "rocco.caixas";
const K_FILA = "rocco.caixas.fila";

export const SLOTS_CAIXA = 6;

/* ---------------- validade ---------------- */

export type EstadoValidade = "vencido" | "critico" | "atencao" | "ok";

/** Vencido (já passou) • Crítico (≤3 meses) • Atenção (≤6 meses) • OK. */
export function estadoValidade(iso: string | null, hoje = new Date()): EstadoValidade | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const meses =
    (Number(m[1]) - hoje.getFullYear()) * 12 + (Number(m[2]) - 1 - hoje.getMonth());
  if (meses < 0) return "vencido";
  if (meses <= 3) return "critico";
  if (meses <= 6) return "atencao";
  return "ok";
}

export const rotuloValidade = (iso: string | null) =>
  iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";

/** "04/2030", "042030" ou "4/30" -> "2030-04-01". */
export function validadeParaIso(texto: string): string | null {
  const d = (texto ?? "").replace(/\D/g, "");
  if (d.length === 6) {
    const mes = Number(d.slice(0, 2));
    const ano = Number(d.slice(2));
    if (mes >= 1 && mes <= 12) return `${ano}-${String(mes).padStart(2, "0")}-01`;
  }
  if (d.length === 4) {
    const mes = Number(d.slice(0, 1));
    const ano = 2000 + Number(d.slice(2));
    if (mes >= 1 && mes <= 12) return `${ano}-${String(mes).padStart(2, "0")}-01`;
  }
  return null;
}

/* ---------------- carga ---------------- */

const daLinha = (r: Record<string, unknown>): EspacoCaixa => ({
  sheetRow: Number(r["sheet_row"]),
  endereco: String(r["endereco"] ?? ""),
  rack: String(r["rack"] ?? ""),
  linha: String(r["linha"] ?? ""),
  coluna: String(r["coluna"] ?? ""),
  slot: Number(r["slot"] ?? 1),
  sku: String(r["sku"] ?? ""),
  descricao: String(r["descricao"] ?? ""),
  validade: (r["validade"] as string | null) ?? null,
  status: String(r["status"] ?? "Disponivel"),
  responsavel: String(r["responsavel"] ?? ""),
});

/** Cache local primeiro; depois o espelho do banco central. */
export async function carregarCaixas(): Promise<EspacoCaixa[]> {
  const local = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;
  try {
    const linhas: Record<string, unknown>[] = [];
    for (let de = 0; ; ) {
      const { data, error } = await supabase
        .from("caixas_fechadas")
        .select("*")
        .order("sheet_row")
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      linhas.push(...(data as Record<string, unknown>[]));
      de += data.length;
      if (data.length < 1000) break;
    }
    if (!linhas.length) return local;
    const espacos = linhas.map(daLinha);
    const fila = await lerFila();
    for (const e of espacos) {
      const p = fila[e.sheetRow];
      if (p) Object.assign(e, p);
    }
    await idbSet(K_CACHE, espacos);
    void enviarPendentesCaixas();
    return espacos ?? [];
  } catch {
    return local;
  }
}

/** Relê a planilha online e atualiza o espelho + cache. */
export async function sincronizarPlanilhaCaixas(): Promise<EspacoCaixa[]> {
  await enviarPendentesCaixas();
  const { espacos } = await sincronizarCaixas();
  await idbSet(K_CACHE, espacos);
  registrarAuditoria({
    tipo: "importacao",
    acao: "Sincronização da planilha online de Caixas Fechadas",
    detalhes: { espacos: espacos.length },
  });
  return espacos;
}

/* ---------------- fila offline ---------------- */

/** Só viajam os campos realmente alterados — o restante da linha fica intacto. */
export type MudancaCaixa = Partial<Pick<EspacoCaixa, "status" | "responsavel" | "validade">>;
type Pendencia = MudancaCaixa & {
  esperado: Pick<EspacoCaixa, "sku" | "descricao" | "endereco" | "slot">;
};
type Fila = Record<number, Pendencia>;

let enviando = false;
let ligado = false;

const lerFila = async (): Promise<Fila> => ((await idbGet(K_FILA)) as Fila | undefined) ?? {};

export async function enviarPendentesCaixas(): Promise<EspacoCaixa[]> {
  if (enviando) return [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return [];
  const fila = await lerFila();
  const linhas = Object.keys(fila);
  if (!linhas.length) return [];
  enviando = true;
  try {
    const alteracoes = linhas.map((row) => ({ sheetRow: Number(row), ...fila[Number(row)]! }));
    const { espacos } = await gravarEspacosCaixas({ data: { alteracoes } });
    const atual = await lerFila();
    for (const row of linhas) {
      const n = Number(row);
      if (JSON.stringify(atual[n]) === JSON.stringify(fila[n])) delete atual[n];
    }
    await idbSet(K_FILA, atual);
    return espacos ?? [];
  } finally {
    enviando = false;
  }
}

/** Liga o reenvio automático da fila (volta da internet / foco na aba). */
export function iniciarSyncCaixas() {
  if (ligado || typeof window === "undefined") return;
  ligado = true;
  window.addEventListener("online", () => void enviarPendentesCaixas());
  window.addEventListener("focus", () => void enviarPendentesCaixas());
}

/** Grava um espaço: cache imediato, fila persistente e envio em segundo plano. */
export async function salvarEspacoCaixa(
  espaco: EspacoCaixa,
  mudanca: MudancaCaixa,
  contexto: { acao: string; de?: string | null },
): Promise<EspacoCaixa> {
  const novo: EspacoCaixa = { ...espaco, ...mudanca };

  const cache = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  await idbSet(
    K_CACHE,
    cache.map((e) => (e.sheetRow === espaco.sheetRow ? novo : e)),
  );

  const fila = await lerFila();
  // Somente os campos da operação atual entram na fila; validade nunca é
  // sobrescrita por uma retirada e status/responsável não mudam ao editar a validade.
  fila[espaco.sheetRow] = {
    ...(fila[espaco.sheetRow] ?? {}),
    ...mudanca,
    esperado: {
      sku: espaco.sku,
      descricao: espaco.descricao,
      endereco: espaco.endereco,
      slot: espaco.slot,
    },
  };
  await idbSet(K_FILA, fila);

  registrarAuditoria({
    tipo: "porta_palete",
    acao: contexto.acao,
    sku: novo.sku || espaco.sku || null,
    de: contexto.de ?? null,
    para: `${novo.endereco} • espaço ${novo.slot}`,
    detalhes: { validade: novo.validade, status: novo.status, responsavel: novo.responsavel },
  });

  const confirmados = await enviarPendentesCaixas();
  const confirmado = confirmados.find((item) => item.sheetRow === espaco.sheetRow) ?? novo;
  const cacheConfirmado = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  await idbSet(
    K_CACHE,
    cacheConfirmado.map((item) => item.sheetRow === espaco.sheetRow ? confirmado : item),
  );
  return confirmado;
}

/* ---------------- estrutura visual ---------------- */

export const ordemNatural = (a: string, b: string) =>
  a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

export type PosicaoCaixa = {
  endereco: string;
  rack: string;
  linha: string;
  coluna: string;
  espacos: EspacoCaixa[];
};
export type BlocoCaixa = {
  rack: string;
  colunas: string[];
  linhas: { linha: string; posicoes: PosicaoCaixa[] }[];
  posicoes: PosicaoCaixa[];
};

/** Agrupa em Rack → Linha (5→1) → Coluna (A→E), tudo derivado da planilha. */
export function agruparCaixas(espacos: EspacoCaixa[]): BlocoCaixa[] {
  const posicoes = new Map<string, PosicaoCaixa>();
  for (const e of espacos) {
    let p = posicoes.get(e.endereco);
    if (!p) {
      p = { endereco: e.endereco, rack: e.rack, linha: e.linha, coluna: e.coluna, espacos: [] };
      posicoes.set(e.endereco, p);
    }
    p.espacos.push(e);
  }
  for (const p of posicoes.values()) p.espacos.sort((a, b) => a.slot - b.slot);

  const racks = new Map<string, PosicaoCaixa[]>();
  for (const p of posicoes.values()) {
    const arr = racks.get(p.rack) ?? [];
    arr.push(p);
    racks.set(p.rack, arr);
  }

  return [...racks.entries()]
    .map(([rack, lista]) => {
      const colunas = [...new Set(lista.map((p) => p.coluna))].sort(ordemNatural);
      const nomes = [...new Set(lista.map((p) => p.linha))].sort((a, b) => ordemNatural(b, a));
      const linhas = nomes.map((linha) => ({
        linha,
        posicoes: lista
          .filter((p) => p.linha === linha)
          .sort((a, b) => ordemNatural(a.coluna, b.coluna)),
      }));
      return { rack, colunas, linhas, posicoes: linhas.flatMap((l) => l.posicoes) };
    })
    .sort((a, b) => ordemNatural(a.rack, b.rack));
}

/** Espaços ocupados ordenados do mais próximo do vencimento. */
export function porValidade(espacos: EspacoCaixa[]): EspacoCaixa[] {
  return espacos
    .filter((e) => e.sku && e.validade)
    .sort((a, b) => (a.validade ?? "").localeCompare(b.validade ?? ""));
}

/** Contadores usados no Painel. */
export function resumoCaixas(espacos: EspacoCaixa[]) {
  let ocupados = 0;
  let vencidos = 0;
  let criticos = 0;
  let atencao = 0;
  for (const e of espacos) {
    if (!e.sku) continue;
    ocupados++;
    const s = estadoValidade(e.validade);
    if (s === "vencido") vencidos++;
    else if (s === "critico") criticos++;
    else if (s === "atencao") atencao++;
  }
  return { total: espacos.length, ocupados, vencidos, criticos, atencao };
}
