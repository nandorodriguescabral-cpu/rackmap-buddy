/**
 * Padrão visual único de endereço em todo o ROCCO.
 *
 *   curto  ->  R01 · R18 · L02 · C
 *   longo  ->  Rua 1 → Rack 18 → Linha 2 → Coluna C
 *
 * Nada aqui altera dados: é apenas apresentação.
 */
import type { Position } from "./types";

const num = (v: unknown) => {
  const d = String(v ?? "").match(/\d+/)?.[0];
  return d ? d.padStart(2, "0") : null;
};

export type PartesEndereco = {
  rua: string | number | null | undefined;
  rack: string | number | null | undefined;
  linha: string | number | null | undefined;
  coluna: string | null | undefined;
};

/** "R01 · R18 · L02 · C" — usa o que existir, na ordem Rua → Rack → Linha → Coluna. */
export function enderecoCurtoPartes(p: PartesEndereco): string {
  const partes: string[] = [];
  const r = num(p.rua);
  if (r) partes.push(`R${r}`);
  const k = num(p.rack);
  if (k) partes.push(`R${k}`);
  const l = num(p.linha) ?? (p.linha ? String(p.linha).toUpperCase() : null);
  if (l) partes.push(`L${l}`);
  if (p.coluna) partes.push(String(p.coluna).toUpperCase());
  return partes.join(" · ");
}

/** "Rua 1 → Rack 18 → Linha 2 → Coluna C" */
export function enderecoLongoPartes(p: PartesEndereco): string {
  const partes: string[] = [];
  const r = String(p.rua ?? "").match(/\d+/)?.[0];
  if (r) partes.push(`Rua ${Number(r)}`);
  const k = String(p.rack ?? "").match(/\d+/)?.[0];
  if (k) partes.push(`Rack ${Number(k)}`);
  if (p.linha != null && p.linha !== "") partes.push(`Linha ${p.linha}`);
  if (p.coluna) partes.push(`Coluna ${String(p.coluna).toUpperCase()}`);
  return partes.join(" → ");
}

export const enderecoCurto = (p: Position) =>
  enderecoCurtoPartes({ rua: p.estacao, rack: p.rack, linha: p.linha, coluna: p.coluna });

export const enderecoLongo = (p: Position) =>
  enderecoLongoPartes({ rua: p.estacao, rack: p.rack, linha: p.linha, coluna: p.coluna });

/**
 * Endereço das Caixas Fechadas: os campos chegam soltos da planilha
 * (rack / linha / coluna) e a Rua não se aplica.
 */
export const enderecoCurtoCaixa = (e: { rack: string; linha: string; coluna: string }) =>
  enderecoCurtoPartes({ rua: null, rack: e.rack, linha: e.linha, coluna: e.coluna });

export const enderecoLongoCaixa = (e: { rack: string; linha: string; coluna: string }) =>
  enderecoLongoPartes({ rua: null, rack: e.rack, linha: e.linha, coluna: e.coluna });

/** Número da rua (para filtros) — 0 quando não houver. */
export const numeroRua = (estacao: string) => Number(estacao.match(/\d+/)?.[0] ?? 0);

/** Rótulo amigável da rua: "Rua 1". */
export const rotuloRua = (estacao: string) =>
  estacao ? estacao.replace(/^(rua)\s*/i, "Rua ") : "Rua —";
