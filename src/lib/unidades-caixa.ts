import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { normalizarSku } from "@/lib/sku";

export type ItemUnidadesCaixa = { sku: string; descricao: string; unidades: number };
export type PreviaUnidadesPorCaixa = {
  nomeArquivo: string;
  total: number;
  validos: ItemUnidadesCaixa[];
  erros: { linha: number; motivo: string }[];
  skusAjustados: number;
};

const texto = (v: unknown) => (v == null ? "" : String(v).trim());
const normalizarCabecalho = (v: string) =>
  v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export function analisarUnidadesPorCaixa(buffer: ArrayBuffer, nomeArquivo: string): PreviaUnidadesPorCaixa {
  const wb = XLSX.read(buffer, { type: "array", raw: false });
  const aba = wb.SheetNames[0];
  if (!aba) throw new Error("A planilha não possui nenhuma aba.");
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(wb.Sheets[aba]!, {
    header: 1, raw: false, defval: null, blankrows: false,
  });
  if (rows.length < 2) throw new Error("A planilha precisa ter cabeçalho e pelo menos um produto.");

  const cabecalhos = (rows[0] ?? []).map((v) => normalizarCabecalho(texto(v)));
  const localizar = (nomes: string[]) => cabecalhos.findIndex((h) => nomes.includes(h));
  const colSku = localizar(["codigo", "codigoproduto", "codmaterial", "codigomaterial", "sku"]);
  const colDescricao = localizar(["descricao", "descricaoproduto", "descmaterial", "material"]);
  const colUnidades = localizar(["quantidade", "quantidadeporcaixa", "unidades", "unidadesporcaixa", "qtdcaixa", "qtdporcaixa", "volumesporcaixa"]);
  const iSku = colSku >= 0 ? colSku : 0;
  const iDescricao = colDescricao >= 0 ? colDescricao : 1;
  const iUnidades = colUnidades >= 0 ? colUnidades : 2;

  const erros: PreviaUnidadesPorCaixa["erros"] = [];
  const mapa = new Map<string, ItemUnidadesCaixa>();
  let total = 0;
  let skusAjustados = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((v) => texto(v) === "")) continue;
    const brutoSku = texto(row[iSku]);
    if (!brutoSku) continue;
    total++;
    const somenteDigitos = brutoSku.replace(/\D/g, "");
    const sku = normalizarSku(brutoSku);
    if (!/^\d{5}$/.test(sku)) {
      erros.push({ linha: i + 1, motivo: `Código inválido: "${brutoSku}"` });
      continue;
    }
    if (somenteDigitos.length === 4) skusAjustados++;
    const descricao = texto(row[iDescricao]);
    const brutoQuantidade = texto(row[iUnidades]).replace(/\./g, "").replace(",", ".");
    const unidades = Number(brutoQuantidade);
    if (!brutoQuantidade || !Number.isSafeInteger(unidades) || unidades <= 0) {
      erros.push({ linha: i + 1, motivo: `Quantidade por caixa inválida para o SKU ${sku}.` });
      continue;
    }
    if (mapa.has(sku)) {
      erros.push({ linha: i + 1, motivo: `SKU duplicado (${sku}); foi mantida a última ocorrência válida.` });
    }
    mapa.set(sku, { sku, descricao, unidades });
  }
  return { nomeArquivo, total, validos: [...mapa.values()].sort((a,b)=>a.sku.localeCompare(b.sku)), erros, skusAjustados };
}

export async function confirmarUnidadesPorCaixa(previa: PreviaUnidadesPorCaixa): Promise<number> {
  const itens = previa.validos;
  for (let i = 0; i < itens.length; i += 500) {
    const lote = itens.slice(i, i + 500);
    const { error } = await supabase.from("produtos").upsert(
      lote.map((item) => ({
        sku: item.sku,
        unidades_por_caixa: item.unidades,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "sku" },
    );
    if (error) throw new Error(`Falha ao salvar unidades por caixa: ${error.message}`);
  }
  return itens.length;
}
