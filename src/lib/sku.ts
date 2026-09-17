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

/* ------------------------------------------------------------------ *
 * Duas posições no mesmo endereço — separador ";"
 *
 * Uma posição pode guardar até 2 SKUs no formato "12345;67890". Quando há
 * apenas um, ele é gravado como "12345;" — o ";" é só um separador técnico
 * que deixa a posição pronta para receber o segundo código; ele NUNCA conta
 * como um segundo produto.
 * ------------------------------------------------------------------ */

export const SEPARADOR_SKU = ";";
/** Sem limite: uma posição pode receber quantos códigos forem necessários. */
export const MAX_SKUS_POSICAO = Number.POSITIVE_INFINITY;

/** Lê o valor armazenado e devolve todos os SKUs válidos da posição. */
export function skusDaPosicao(codigo: string | null | undefined): string[] {
  if (!codigo) return [];
  const skus: string[] = [];
  for (const parte of String(codigo).split(SEPARADOR_SKU)) {
    const s = normalizarSku(parte);
    if (s && !skus.includes(s)) skus.push(s);
  }
  return skus.slice(0, MAX_SKUS_POSICAO);
}

/** Formato de armazenamento: "12345;" com 1 SKU, "12345;67890" com 2. */
export function codigoArmazenado(skus: string[]): string | null {
  const lista = skus.filter(Boolean).slice(0, MAX_SKUS_POSICAO);
  if (!lista.length) return null;
  return lista.length === 1 ? `${lista[0]}${SEPARADOR_SKU}` : lista.join(SEPARADOR_SKU);
}

/** Texto exibido/exportado: sem o separador solto no fim. */
export function rotuloCodigos(codigo: string | null | undefined): string {
  return skusDaPosicao(codigo).join(SEPARADOR_SKU);
}
