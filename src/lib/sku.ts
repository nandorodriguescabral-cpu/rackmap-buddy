/**
 * Extração do SKU a partir do código lido pelo leitor de código de barras.
 *
 * Regra do estoque: o SKU são os 5 dígitos imediatamente ANTERIORES ao último
 * dígito do código completo.
 *
 *   7891234567 -> 23456
 *   7898765432 -> 76543
 *
 * Códigos já com 5 dígitos são aceitos como estão (digitação manual).
 */
export function extrairSku(entrada: string): string | null {
  const d = (entrada ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 5) return d;
  if (d.length < 6) return null;
  return d.slice(d.length - 6, d.length - 1);
}

/** true quando o texto já tem tamanho suficiente para virar um SKU. */
export const pareceCodigoCompleto = (v: string) => v.replace(/\D/g, "").length >= 6;
