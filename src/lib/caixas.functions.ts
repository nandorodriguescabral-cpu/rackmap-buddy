/**
 * Caixas Fechadas — tipos e utilidades de data.
 *
 * A planilha ONLINE não participa mais de nenhuma operação. O banco do módulo
 * vem da planilha baixada (.xlsx) importada na aba Importação de Dados.
 */

export type EspacoCaixa = {
  sheetRow: number;
  endereco: string;
  rack: string;
  linha: string;
  coluna: string;
  slot: number;
  sku: string;
  descricao: string;
  /** ISO "AAAA-MM-DD" (dia sempre 01) ou null */
  validade: string | null;
  status: string;
  responsavel: string;
  reembalada: boolean;
  quantidadeUnidadesCaixa: number | null;
};

const EPOCH = Date.UTC(1899, 11, 30);
const DIA = 86400000;

/** Serial/valor exibido do Excel -> data ISO (mês + ano). */
export function serialParaIso(v: unknown): string | null {
  if (typeof v === "number" && v > 1000) {
    const d = new Date(EPOCH + v * DIA);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
  }
  const t = String(v ?? "").trim();
  const mm = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (mm) return `${mm[2]}-${mm[1]!.padStart(2, "0")}-01`;
  const dd = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dd) return `${dd[3]}-${dd[2]!.padStart(2, "0")}-01`;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-01`;
  return null;
}

/** "AAAA-MM-DD" -> serial do Excel. */
export function isoParaSerial(iso: string | null): number | "" {
  if (!iso) return "";
  const m = iso.match(/^(\d{4})-(\d{2})/);
  if (!m) return "";
  return Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - EPOCH) / DIA);
}
