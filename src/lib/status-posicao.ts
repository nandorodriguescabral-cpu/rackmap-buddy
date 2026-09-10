/**
 * Capacidade física das posições do ENDEREÇAMENTO OFICIAL.
 *
 * O status é uma informação operacional separada do endereço: marcar uma
 * posição como CHEIA não altera SKU, descrição, Base Geral nem endereço.
 */
import type { Position, StatusFisico } from "./types";

export type { StatusFisico };

/** Status efetivo: SKU endereçado => ocupada; senão o status gravado. */
export function statusFisico(p: Position): StatusFisico {
  if (p.codigo) return "ocupada";
  return p.status === "cheia" ? "cheia" : "livre";
}

export const rotuloStatusFisico: Record<StatusFisico, string> = {
  livre: "Livre",
  ocupada: "Ocupada",
  cheia: "Cheia",
};

/** Só pode receber produto quem não está ocupada nem bloqueada. */
export const disponivelParaEnderecar = (p: Position) => statusFisico(p) === "livre";

/** Contadores reais de capacidade de um conjunto de posições oficiais. */
export function capacidadePosicoes(posicoes: Position[]) {
  let ocupadas = 0;
  let cheias = 0;
  for (const p of posicoes) {
    const s = statusFisico(p);
    if (s === "ocupada") ocupadas += 1;
    else if (s === "cheia") cheias += 1;
  }
  return { total: posicoes.length, ocupadas, cheias, livres: posicoes.length - ocupadas - cheias };
}
