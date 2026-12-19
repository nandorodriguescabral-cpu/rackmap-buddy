/**
 * Caixas Fechadas — mapa visual alimentado pela última planilha importada.
 *
 * O banco central e o IndexedDB são espelhos da fonte oficial atual. Toda
 * alteração entra numa fila persistente reenviada quando a internet volta.
 */
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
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
  iso ? `${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "";

/** Aceita MM/AA, MM/AAAA e versões sem separador; mantém o ano completo internamente. */
export function validadeParaIso(texto: string): string | null {
  const match = (texto ?? "").trim().match(/^(\d{1,2})\s*[/. -]?\s*(\d{2}|\d{4})$/);
  if (!match) return null;
  const mes = Number(match[1]);
  const anoBruto = match[2];
  if (!anoBruto) return null;
  const ano = anoBruto.length === 2 ? 2000 + Number(anoBruto) : Number(anoBruto);
  if (mes < 1 || mes > 12 || ano < 2000) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-01`;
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
  reembalada: Boolean(r["reembalada"] ?? false),
  quantidadeUnidadesCaixa: r["quantidade_unidades_caixa"] == null ? null : Number(r["quantidade_unidades_caixa"]),
});

/** Recebe atualizações feitas por outros dispositivos e mantém o cache local alinhado. */
export function ouvirMudancasCaixas(onAtualizar: (espaco: EspacoCaixa) => void) {
  const canal = supabase
    .channel("caixas-fechadas-dados")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "caixas_fechadas" },
      async (evento) => {
        if (evento.eventType === "DELETE") return;
        const registro = evento.new as Record<string, unknown>;
        if (registro["sheet_row"] == null) return;
        const atualizado = daLinha(registro);
        const cache = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
        const existe = cache.some((item) => item.sheetRow === atualizado.sheetRow);
        const novoCache = existe
          ? cache.map((item) => item.sheetRow === atualizado.sheetRow ? atualizado : item)
          : [...cache, atualizado];
        await idbSet(K_CACHE, novoCache);
        onAtualizar(atualizado);
      },
    )
    .subscribe();

  return () => void supabase.removeChannel(canal);
}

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
  Pick<EspacoCaixa, "sku" | "descricao" | "status" | "responsavel" | "validade" | "reembalada" | "quantidadeUnidadesCaixa">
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
 * Limpa os produtos e validades de um rack exato, preservando o rack,
 * endereços, posições e estados físicos.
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
  if (!rackExato) throw new Error("Rack inválido para limpeza.");

  // Aguarda gravações pendentes para não recolocar SKUs depois da limpeza.
  await enviarPendentesCaixas();

  const { data: registros, error: erroLeitura } = await supabase
    .from("caixas_fechadas")
    .select("*")
    .eq("rack", rackExato);
  if (erroLeitura) throw new Error(erroLeitura.message);
  if (!registros?.length) throw new Error(`Não encontrei posições do Rack ${rackExato}.`);

  const skus = registros.filter((e) => Boolean(e.sku)).length;
  const validades = registros.filter((e) => Boolean(e.validade)).length;
  const sheetRows = registros.map((e) => Number(e.sheet_row));

  // Uma única atualização SQL, filtrada por igualdade exata, mantém as linhas.
  const { data: atualizados, error: erroAtualizar } = await supabase
    .from("caixas_fechadas")
    .update({
      sku: "",
      descricao: "",
      validade: null,
      status: STATUS_DISPONIVEL,
      responsavel: "",
      reembalada: false,
      quantidade_unidades_caixa: null,
      updated_at: new Date().toISOString(),
    })
    .eq("rack", rackExato)
    .select("*");
  if (erroAtualizar) throw new Error(erroAtualizar.message);
  if ((atualizados ?? []).length !== registros.length)
    throw new Error("Não foi possível confirmar a limpeza de todas as posições deste rack.");

  const limpos = (atualizados ?? []).map((e) => daLinha(e as Record<string, unknown>));
  const cache = ((await idbGet(K_CACHE)) as EspacoCaixa[] | undefined) ?? [];
  const porLinha = new Map(limpos.map((e) => [e.sheetRow, e]));
  await idbSet(K_CACHE, cache.map((e) => porLinha.get(e.sheetRow) ?? e));

  const fila = await lerFila();
  for (const sheetRow of sheetRows) delete fila[sheetRow];
  await idbSet(K_FILA, fila);
  definirSync(Object.keys(fila).length ? "pendente" : "sincronizado");

  const enderecos = new Set(registros.map((e) => String(e.endereco ?? "")));

  // Uma entrada por SKU/slot: a limpeza em massa também precisa ser auditável
  // individualmente, inclusive quando o mesmo código aparece em várias posições.
  for (const registro of registros) {
    const sku = String(registro.sku ?? "").trim();
    if (!sku) continue;
    const local = `${String(registro.endereco ?? "")} • espaço ${String(registro.slot ?? "")}`;
    registrarAuditoria({
      tipo: "porta_palete",
      acao: "Retirada por limpeza do rack",
      sku,
      de: local,
      para: `Espaço vazio — ${local}`,
      detalhes: {
        rack: rackExato,
        endereco: String(registro.endereco ?? ""),
        linha: String(registro.linha ?? ""),
        coluna: String(registro.coluna ?? ""),
        slot: Number(registro.slot ?? 0),
        codigoAnterior: sku,
        codigoNovo: "",
        statusAnterior: String(registro.status ?? ""),
        statusNovo: STATUS_DISPONIVEL,
        motivo: "Limpeza em massa do rack",
      },
    });
  }

  return { rack: rackExato, espacos: registros.length, posicoes: enderecos.size, skus, validades, sheetRows };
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
      const camposBanco: Record<string, unknown> = { ...mudanca };
      if (mudanca.quantidadeUnidadesCaixa !== undefined) {
        camposBanco["quantidade_unidades_caixa"] = mudanca.quantidadeUnidadesCaixa;
        delete camposBanco["quantidadeUnidadesCaixa"];
      }
      const { data, error } = await supabase
        .from("caixas_fechadas")
        .update({ ...camposBanco, updated_at: new Date().toISOString() })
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
  contexto: { acao: string; de?: string | null; responsavel?: string | null; unidadesPorCaixa?: number | null },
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

  const local = `${novo.endereco} • espaço ${novo.slot}`;
  const codigoAnterior = espaco.sku?.trim() || "";
  const codigoNovo = novo.sku?.trim() || "";
  const responsavelAcao = contexto.responsavel || novo.responsavel || null;

  registrarAuditoria({
    tipo: "porta_palete",
    acao: contexto.acao,
    sku: codigoNovo || codigoAnterior || null,
    // A comparação é sempre do espaço físico específico. Um SKU pode existir
    // em outros slots; isso não significa que este slot já tinha endereço.
    de: codigoAnterior ? local : `Espaço vazio — ${local}`,
    para: codigoNovo ? local : `Espaço vazio — ${local}`,
    detalhes: {
      endereco: novo.endereco,
      rack: novo.rack,
      linha: novo.linha,
      coluna: novo.coluna,
      slot: novo.slot,
      codigoAnterior,
      codigoNovo,
      descricaoAnterior: espaco.descricao,
      descricaoNova: novo.descricao,
      statusAnterior: espaco.status,
      statusNovo: novo.status,
      validadeAnterior: espaco.validade,
      validadeNova: novo.validade,
      responsavelAlteracao: responsavelAcao,
      // Snapshot do cadastro no momento da operação.
      unidadesPorCaixa: contexto.unidadesPorCaixa ?? null,
      ...(contexto.acao.toLowerCase().includes("retirada em caixas fechadas") && contexto.unidadesPorCaixa
        ? { quantidadeCaixas: 1, quantidadeUnidades: contexto.unidadesPorCaixa }
        : {}),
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
