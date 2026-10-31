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
 *  - rejeita listas e caracteres inválidos, sem concatenar códigos;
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
  if (!/^\d+$/.test(s)) return "";
  return s.length >= 5 ? s : s.padStart(5, "0");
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
  // SKU textual com zeros explícitos não é um código de barras completo.
  const texto = entrada.trim();
  if (/^0\d{4,}$/.test(texto)) return normalizarSku(texto);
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
 * Uma posição armazena os SKUs como texto separados exclusivamente por ";"
 * (ex.: "12345;67890"). A leitura ignora tokens vazios e elimina duplicatas.
 * O limite/capacidade operacional deve ser validado na regra do módulo,
 * não nesta função de serialização.
 * ------------------------------------------------------------------ */

export const SEPARADOR_SKU = ";";
/** Serialização sem limite embutido; a regra de capacidade pertence ao módulo. */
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

/** Formato de armazenamento: "12345" com 1 SKU, "12345;67890" com 2. */
export function codigoArmazenado(skus: string[]): string | null {
  const lista = [...new Set(skus.map(normalizarSku).filter(Boolean))];
  if (!lista.length) return null;
  return lista.join(SEPARADOR_SKU);
}

/** Texto exibido/exportado: sem o separador solto no fim. */
export function rotuloCodigos(codigo: string | null | undefined): string {
  return skusDaPosicao(codigo).join(SEPARADOR_SKU);
}
