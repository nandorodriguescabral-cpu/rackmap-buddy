/**
 * SKU — função central de normalização.
 *
 * O SKU é SEMPRE tratado como TEXTO. Nunca é convertido em número, nunca sofre
 * operação matemática. Esta é a única regra de normalização do sistema e deve
 * ser usada na importação, pesquisa, bipagem, mapa, Porta-Palete e auditoria.
 *
 * Regras:
 *  - converte para string e remove espaços (inclusive invisíveis / NBSP);
 *  - corrige células numéricas do Excel ("12345.0", "1.2345e+4");
 *  - mantém apenas dígitos (os códigos do estoque são numéricos);
 *  - padroniza em 5 dígitos com zeros à esquerda ("1234" -> "01234"),
 *    preservando "01234" quando esse é o valor real da planilha.
 */
export function normalizarSku(valor: unknown): string {
  if (valor == null) return "";
  let s = String(valor)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, "")
    .trim();
  if (!s) return "";
  // célula numérica do Excel: "12345.0" ou notação científica
  if (/^\d+(\.0+)?$/.test(s)) s = s.replace(/\.0+$/, "");
  else if (/^\d(\.\d+)?e\+?\d+$/i.test(s)) s = BigInt(Math.round(Number(s))).toString();
  const d = s.replace(/\D/g, "");
  if (!d) return "";
  return d.length >= 5 ? d.slice(-5) : d.padStart(5, "0");
}

/**
 * Extração do SKU a partir do código lido pelo leitor de código de barras.
 *
 * Regra do estoque: o SKU são os 5 dígitos imediatamente ANTERIORES ao último
 * dígito do código completo.
 *
 *   7891234567 -> 23456
 *   7898765432 -> 76543
 *
 * Códigos com até 5 dígitos são normalizados como estão (digitação manual).
 */
export function extrairSku(entrada: string): string | null {
  const d = (entrada ?? "").replace(/[\u200B-\u200D\uFEFF\u00A0]/g, "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length <= 5) return normalizarSku(d);
  if (d.length < 6) return null;
  return normalizarSku(d.slice(d.length - 6, d.length - 1));
}

/** true quando o texto já tem tamanho suficiente para virar um SKU. */
export const pareceCodigoCompleto = (v: string) => v.replace(/\D/g, "").length >= 6;
