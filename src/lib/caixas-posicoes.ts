import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import type { PosicaoCaixa } from "./caixas";

const CACHE = "rocco.caixas.posicoes.fisicas";

export type StatusFisicoCaixa = "livre" | "ocupada" | "cheia";
export type EstadoPosicaoCaixa = {
  endereco: string;
  rack: string;
  linha: string;
  coluna: string;
  status: StatusFisicoCaixa;
};

const porEndereco = (linhas: EstadoPosicaoCaixa[]) =>
  Object.fromEntries(linhas.map((linha) => [linha.endereco, linha])) as Record<string, EstadoPosicaoCaixa>;

export async function carregarStatusPosicoesCaixas(
  posicoes: PosicaoCaixa[],
): Promise<Record<string, EstadoPosicaoCaixa>> {
  const cache = ((await idbGet(CACHE)) as Record<string, EstadoPosicaoCaixa> | undefined) ?? {};
  try {
    const { data, error } = await supabase.from("caixas_fechadas_posicoes").select("*");
    if (error) throw new Error(error.message);
    const existentes = porEndereco(
      (data ?? []).map((linha) => ({
        endereco: linha.endereco,
        rack: linha.rack,
        linha: linha.linha,
        coluna: linha.coluna,
        status: linha.status_fisico as StatusFisicoCaixa,
      })),
    );
    const faltantes = posicoes
      .filter((posicao) => !existentes[posicao.endereco])
      .map((posicao) => ({
        endereco: posicao.endereco,
        rack: posicao.rack,
        linha: posicao.linha,
        coluna: posicao.coluna,
        status_fisico: posicao.espacos.some((espaco) => espaco.sku) ? "ocupada" : "livre",
      }));
    if (faltantes.length) {
      const { error: erroInsercao } = await supabase
        .from("caixas_fechadas_posicoes")
        .upsert(faltantes, { onConflict: "endereco", ignoreDuplicates: true });
      if (erroInsercao) throw new Error(erroInsercao.message);
      for (const item of faltantes) existentes[item.endereco] = {
        endereco: item.endereco,
        rack: item.rack,
        linha: item.linha,
        coluna: item.coluna,
        status: item.status_fisico as StatusFisicoCaixa,
      };
    }
    await idbSet(CACHE, existentes);
    return existentes;
  } catch {
    return cache;
  }
}

export async function salvarStatusPosicaoCaixa(
  posicao: PosicaoCaixa,
  status: StatusFisicoCaixa,
): Promise<void> {
  const { error } = await supabase.from("caixas_fechadas_posicoes").upsert({
    endereco: posicao.endereco,
    rack: posicao.rack,
    linha: posicao.linha,
    coluna: posicao.coluna,
    status_fisico: status,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  const cache = ((await idbGet(CACHE)) as Record<string, EstadoPosicaoCaixa> | undefined) ?? {};
  cache[posicao.endereco] = {
    endereco: posicao.endereco,
    rack: posicao.rack,
    linha: posicao.linha,
    coluna: posicao.coluna,
    status,
  };
  await idbSet(CACHE, cache);
}

export function ouvirStatusPosicoesCaixas(onMudar: () => void) {
  const canal = supabase
    .channel("caixas-fechadas-posicoes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "caixas_fechadas_posicoes" },
      onMudar,
    )
    .subscribe();
  return () => void supabase.removeChannel(canal);
}

export const rotuloStatusPosicaoCaixa: Record<StatusFisicoCaixa, string> = {
  livre: "Livre",
  ocupada: "Ocupada",
  cheia: "Cheia/bloqueada",
};