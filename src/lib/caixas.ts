/**
 * Caixas Fechadas — mapa visual alimentado pela última planilha importada.
 *
 * O banco central e o IndexedDB são espelhos da fonte oficial atual. Toda
 * alteração entra numa fila persistente reenviada quando a internet volta.
 */
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { removerCacheStatusEspacosCaixas } from "./caixas-espacos";
import type { EspacoCaixa } from "./caixas.functions";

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


/* ---------------- status internos ---------------- */

export const STATUS_DISPONIVEL = "Disponivel";
export const STATUS_RETIRADA = "Retirado";

export const estaRetirada = (status: string) =>
  (status ?? "").trim().toLowerCase().startsWith("retir");

/* ---------------- estado da sincronização ---------------- */

export type EstadoSync = "sincronizado" | "sincronizando" | "pendente";

let estadoSync: EstadoSync = "sincronizado";
let ouvintesSync: ((estado: EstadoSync) => void)[] = [];

const definirSync = (estado: EstadoSync) => {
  estadoSync = estado;
  for (const fn of ouvintesSync) fn(estado);
};

export function aoMudarSyncCaixas(fn: (estado: EstadoSync) => void) {
  ouvintesSync.push(fn);
  fn(estadoSync);
  return () => {
    ouvintesSync = ouvintesSync.filter((o) => o !== fn);
  };
}

/* ---------------- fila offline (base interna) ---------------- */

/** Só viajam os campos realmente alterados — o restante do registro fica intacto. */
export type MudancaCaixa = Partial<
  Pick<EspacoCaixa, "sku" | "descricao" | "status" | "responsavel" | "validade">
>;

/** O Postgres aceita NULL para validade ausente, nunca string vazia. */
const normalizarMudancaCaixa = (mudanca: MudancaCaixa): MudancaCaixa => ({
  ...mudanca,
  ...(mudanca.validade === "" ? { validade: null } : {}),
});
type Fila = Record<number, MudancaCaixa>;

let envioEmCurso: Promise<EspacoCaixa[]> | null = null;
let ligado = false;

const lerFila = async (): Promise<Fila> => ((await idbGet(K_FILA)) as Fila | undefined) ?? {};

/** Troca o espelho local junto com uma nova importação oficial. */
export async function substituirCacheCaixas(espacos: EspacoCaixa[]) {
  await Promise.all([idbSet(K_CACHE, espacos), idbDel(K_FILA)]);
  definirSync("sincronizado");
}

/**
 * Exclui um rack usando igualdade exata do campo rack em TODAS as tabelas
 * do Porta-Palete. As linhas são guardadas antes da exclusão para permitir
 * restauração caso uma das tabelas falhe.
 */
export type ResultadoExclusaoRack = {
  rack: string;
  espacos: number;
  posicoes: number;
  skus: number;
  validades: number;
  sheetRows: number[];
};

export async function excluirRackCaixas(rack: string): Promise<ResultadoExclusaoRack> {
  const rackExato = rack.trim();
  if (!rackExato) throw new Error("Rack inválido para exclusão.");

  // Primeiro conclui as alterações pendentes para não deixar uma gravação
  // atrasada recriar dados depois que o rack for removido.
  await enviarPendentesCaixas();

  const [caixasResp, espacosResp, posicoesResp] = await Promise.all([
    supabase.from("caixas_fechadas").select("*").eq("rack", rackExato),
    supabase.from("caixas_fechadas_espacos").select("*").eq("rack", rackExato),
    supabase.from("caixas_fechadas_posicoes").select("*").eq("rack", rackExato),
  ]);
  if (caixasResp.error) throw new Error(caixasResp.error.message);
  if (espacosResp.error) throw new Error(espacosResp.error.message);
  if (posicoesResp.error) throw new Error(posicoesResp.error.message);

  const caixas = caixasResp.data ?? [];
  const espacosFisicos = espacosResp.data ?? [];
  const posicoesLegadas = posicoesResp.data ?? [];
  if (!caixas.length && !espacosFisicos.length && !posicoesLegadas.length) {
    throw new Error(`Não encontrei registros do Rack ${rackExato} para excluir.`);
  }

  let caixasExcluidas: typeof caixas = [];
  let espacosExcluidos: typeof espacosFisicos = [];
  let posicoesExcluidas: typeof posicoesLegadas = [];

  try {
    const rCaixas = await supabase
      .from("caixas_fechadas")
      .delete()
      .eq("rack", rackExato)
      .select("*");
    if (rCaixas.error) throw new Error(rCaixas.error.message);
    caixasExcluidas = rCaixas.data ?? [];
    if (caixasExcluidas.length !== caixas.length)
      throw new Error("A exclusão das caixas não correspondeu exatamente ao rack selecionado.");

    const rEspacos = await supabase
      .from("caixas_fechadas_espacos")
      .delete()
      .eq("rack", rackExato)
      .select("*");
    if (rEspacos.error) throw new Error(rEspacos.error.message);
    espacosExcluidos = rEspacos.data ?? [];
    if (espacosExcluidos.length !== espacosFisicos.length)
      throw new Error("A exclusão dos espaços físicos não correspondeu exatamente ao rack selecionado.");

    const rPosicoes = await supabase
      .from("caixas_fechadas_posicoes")
      .delete()
      .eq("rack", rackExato)
      .select("*");
    if (rPosicoes.error) throw new Error(rPosicoes.error.message);
    posicoesExcluidas = rPosicoes.data ?? [];
    if (posicoesExcluidas.length !== posicoesLegadas.length)
      throw new Error("A exclusão das posições não correspondeu exatamente ao rack selecionado.");
  } catch (erro) {
    // Se uma etapa falhar, restaura somente os registros efetivamente removidos.
    if (caixasExcluidas.length) {
      const { error } = await supabase.from("caixas_fechadas").upsert(caixasExcluidas as never, { onConflict: "sheet_row" });
      if (error) throw new Error(`Falha na exclusão e também na restauração das caixas: ${error.message}`);
    }
    if (espacosExcluidos.length) {
      const { error } = await supabase.from("caixas_fechadas_espacos").upsert(espacosExcluidos as never, { onConflict: "sheet_row" });
      if (error) throw new Error(`Falha na exclusão e também na restauração dos espaços: ${error.message}`);
    }
    if (posicoesExcluidas.length) {
      const { error } = await supabase.from("caixas_fechadas_posicoes").upsert(posicoesExcluidas as never, { onConflict: "endereco" });
      if (error) throw new Error(`Falha na exclusão e também na restauração das posições: ${error.message}`);
    }
    throw erro;
  }

  const sheetRows = [...new Set([
    ...caixas.map((e) => e.sheet_row),
    ...espacosFisicos.map((e) => e.sheet_row),
  ])];
  const cache = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  await idbSet(K_CACHE, cache.filter((e) => e.rack !== rackExato));

  const fila = await lerFila();
  for (const sheetRow of sheetRows) delete fila[sheetRow];
  await idbSet(K_FILA, fila);
  await removerCacheStatusEspacosCaixas(sheetRows);
  definirSync(Object.keys(fila).length ? "pendente" : "sincronizado");

  const enderecos = new Set([
    ...caixas.map((e) => e.endereco),
    ...espacosFisicos.map((e) => e.endereco),
    ...posicoesLegadas.map((e) => e.endereco),
  ]);
  const skus = caixas.filter((e) => Boolean(e.sku)).length;
  const validades = caixas.filter((e) => Boolean(e.validade)).length;

  registrarAuditoria({
    tipo: "porta_palete",
    acao: "Excluir rack completo",
    sku: null,
    de: `Rack ${rackExato}`,
    para: null,
    detalhes: {
      rack: rackExato,
      posicoes: enderecos.size,
      espacos: caixas.length,
      skus,
      validades,
      sheetRows,
    },
  });

  return {
    rack: rackExato,
    espacos: caixas.length,
    posicoes: enderecos.size,
    skus,
    validades,
    sheetRows,
  };
}

/**
 * Envia as alterações pendentes para a base interna (tabela do sistema).
 * Cada registro recebe apenas os campos alterados — nada de planilha.
 */
async function processarFilaCaixas(): Promise<EspacoCaixa[]> {
  const fila = await lerFila();
  const linhas = Object.keys(fila).map(Number);
  if (!linhas.length) {
    definirSync("sincronizado");
    return [];
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    definirSync("pendente");
    return [];
  }

  definirSync("sincronizando");
  const confirmados: EspacoCaixa[] = [];
  try {
    for (const row of linhas) {
      const mudancaOriginal = fila[row]!;
      const mudanca = normalizarMudancaCaixa(mudancaOriginal);
      const { data, error } = await supabase
        .from("caixas_fechadas")
        .update({ ...mudanca, updated_at: new Date().toISOString() })
        .eq("sheet_row", row)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      // UPDATE sem retorno normalmente indica linha inexistente ou bloqueio de RLS.
      // Nunca descarte a fila: a alteração ainda não foi confirmada no banco.
      if (!data) throw new Error(`Não foi possível confirmar a gravação do espaço da linha ${row}. Verifique o acesso e se a linha ainda existe na base.`);
      confirmados.push(daLinha(data as Record<string, unknown>));
      const atual = await lerFila();
      if (JSON.stringify(atual[row]) === JSON.stringify(mudancaOriginal)) delete atual[row];
      await idbSet(K_FILA, atual);
    }
    definirSync(Object.keys(await lerFila()).length ? "pendente" : "sincronizado");
    return confirmados;
  } catch (e) {
    definirSync("pendente");
    throw e;
  }
}

/** Envio único por vez; chamadas concorrentes aguardam e drenam a fila restante. */
export async function enviarPendentesCaixas(): Promise<EspacoCaixa[]> {
  if (envioEmCurso) {
    await envioEmCurso;
    if (Object.keys(await lerFila()).length) return enviarPendentesCaixas();
    return [];
  }
  const envio = processarFilaCaixas();
  envioEmCurso = envio;
  try {
    return await envio;
  } finally {
    if (envioEmCurso === envio) envioEmCurso = null;
  }
}

/** Liga o reenvio automático da fila (volta da internet / foco na aba). */
export function iniciarSyncCaixas() {
  if (ligado || typeof window === "undefined") return;
  ligado = true;
  window.addEventListener("online", () => void enviarPendentesCaixas().catch(() => {}));
  window.addEventListener("focus", () => void enviarPendentesCaixas().catch(() => {}));
}

/** Grava um registro: cache imediato, fila persistente e envio incremental. */
export async function salvarEspacoCaixa(
  espaco: EspacoCaixa,
  mudanca: MudancaCaixa,
  contexto: { acao: string; de?: string | null; responsavel?: string | null },
): Promise<EspacoCaixa> {
  const mudancaSegura = normalizarMudancaCaixa(mudanca);
  const novo: EspacoCaixa = { ...espaco, ...mudancaSegura };

  const cache = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  await idbSet(
    K_CACHE,
    cache.map((e) => (e.sheetRow === espaco.sheetRow ? novo : e)),
  );

  const fila = await lerFila();
  fila[espaco.sheetRow] = normalizarMudancaCaixa({ ...(fila[espaco.sheetRow] ?? {}), ...mudancaSegura });
  await idbSet(K_FILA, fila);
  definirSync("pendente");

  registrarAuditoria({
    tipo: "porta_palete",
    acao: contexto.acao,
    sku: novo.sku || espaco.sku || null,
    de: contexto.de ?? null,
    para: `${novo.endereco} • espaço ${novo.slot}`,
    detalhes: {
      codigo: espaco.sku,
      descricao: espaco.descricao,
      rack: espaco.rack,
      linha: espaco.linha,
      coluna: espaco.coluna,
      espaco: espaco.slot,
      statusAnterior: espaco.status,
      statusNovo: novo.status,
      validade: novo.validade,
      responsavelAlteracao: contexto.responsavel ?? novo.responsavel ?? null,
    },
  });

  const confirmados = await enviarPendentesCaixas();
  const confirmado = confirmados.find((item) => item.sheetRow === espaco.sheetRow) ?? novo;
  const cacheConfirmado = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  await idbSet(
    K_CACHE,
    cacheConfirmado.map((item) => (item.sheetRow === espaco.sheetRow ? confirmado : item)),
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
