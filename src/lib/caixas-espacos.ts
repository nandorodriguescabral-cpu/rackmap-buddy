/**
 * Capacidade física INDIVIDUAL de cada espaço de SKU das Caixas Fechadas.
 *
 * Cada linha da planilha (um espaço) tem seu próprio status livre/ocupada/cheia.
 * Esse status é independente do status da caixa (Disponível/Retirada): retirar
 * uma caixa NÃO libera automaticamente o espaço.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import type { EspacoCaixa } from "./caixas.functions";

const CACHE = "rocco.caixas.espacos.fisicos";

export type StatusFisicoCaixa = "livre" | "ocupada" | "cheia";
export type MapaStatusEspacos = Record<number, StatusFisicoCaixa>;

export const rotuloStatusEspacoCaixa: Record<StatusFisicoCaixa, string> = {
  livre: "Livre",
  ocupada: "Ocupada",
  cheia: "Cheia/bloqueada",
};

/** Substitui o espelho físico quando uma nova planilha vira a base oficial. */
export async function substituirCacheStatusEspacosCaixas(mapa: MapaStatusEspacos) {
  await idbSet(CACHE, mapa);
}

/** Lê o status de todos os espaços; inicializa apenas os que ainda não existem. */
export async function carregarStatusEspacosCaixas(
  espacos: EspacoCaixa[],
): Promise<MapaStatusEspacos> {
  const cache = ((await idbGet(CACHE)) as MapaStatusEspacos | undefined) ?? {};
  try {
    const mapa: MapaStatusEspacos = {};
    for (let de = 0; ; ) {
      const { data, error } = await supabase
        .from("caixas_fechadas_espacos")
        .select("sheet_row,status_fisico")
        .order("sheet_row")
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      for (const linha of data) mapa[linha.sheet_row] = linha.status_fisico as StatusFisicoCaixa;
      de += data.length;
      if (data.length < 1000) break;
    }

    const faltantes = espacos
      .filter((espaco) => mapa[espaco.sheetRow] === undefined)
      .map((espaco) => ({
        sheet_row: espaco.sheetRow,
        endereco: espaco.endereco,
        rack: espaco.rack,
        linha: espaco.linha,
        coluna: espaco.coluna,
        slot: espaco.slot,
        status_fisico: espaco.sku ? "ocupada" : "livre",
      }));
    if (faltantes.length) {
      const { error } = await supabase
        .from("caixas_fechadas_espacos")
        .upsert(faltantes, { onConflict: "sheet_row", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      for (const item of faltantes) mapa[item.sheet_row] = item.status_fisico as StatusFisicoCaixa;
    }

    await idbSet(CACHE, mapa);
    return mapa;
  } catch {
    return cache;
  }
}

/** Remove do cache local somente os espaços pertencentes ao rack excluído. */
export async function removerCacheStatusEspacosCaixas(sheetRows: number[]) {
  if (!sheetRows.length) return;
  const mapa = ((await idbGet(CACHE)) as MapaStatusEspacos | undefined) ?? {};
  for (const sheetRow of sheetRows) delete mapa[sheetRow];
  await idbSet(CACHE, mapa);
}

/** Atualiza somente o espaço alterado (cache + nuvem). */
export async function salvarStatusEspacoCaixa(
  espaco: EspacoCaixa,
  status: StatusFisicoCaixa,
): Promise<void> {
  const cache = ((await idbGet(CACHE)) as MapaStatusEspacos | undefined) ?? {};
  cache[espaco.sheetRow] = status;
  await idbSet(CACHE, cache);
  const { error } = await supabase.from("caixas_fechadas_espacos").upsert(
    {
      sheet_row: espaco.sheetRow,
      endereco: espaco.endereco,
      rack: espaco.rack,
      linha: espaco.linha,
      coluna: espaco.coluna,
      slot: espaco.slot,
      status_fisico: status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "sheet_row" },
  );
  if (error) throw new Error(error.message);
}

export function ouvirStatusEspacosCaixas(onMudar: (linha: number, status: StatusFisicoCaixa) => void) {
  const canal = supabase
    .channel("caixas-fechadas-espacos")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "caixas_fechadas_espacos" },
      (evento) => {
        const novo = evento.new as { sheet_row?: number; status_fisico?: string } | null;
        if (novo?.sheet_row) onMudar(novo.sheet_row, novo.status_fisico as StatusFisicoCaixa);
      },
    )
    .subscribe();
  return () => void supabase.removeChannel(canal);
}

/** Contagem por ESPAÇO individual (nunca por rack/posição inteira). */
export function contarEspacos(mapa: MapaStatusEspacos) {
  const valores = Object.values(mapa);
  return {
    livres: valores.filter((s) => s === "livre").length,
    ocupadas: valores.filter((s) => s === "ocupada").length,
    cheias: valores.filter((s) => s === "cheia").length,
  };
}
