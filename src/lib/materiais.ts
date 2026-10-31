/**
 * Base Geral de Materiais.
 *
 * Planilha separada da base de endereçamento: traz SKU, descrição, estoque e
 * demais colunas disponíveis. O SKU é a chave de relacionamento com o mapa.
 * A importação nunca grava direto: primeiro gera uma pré-visualização.
 */
import * as XLSX from "xlsx";
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { normalizarSku } from "./sku";
import { fonteAtiva, garantirFontes, registrarFonte } from "./fontes";

export const K_MATERIAIS = "end.materiais";

export type Material = {
  sku: string;
  descricao: string;
  estoque: number | null;
  extra: Record<string, string>;
};

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

const acharCol = (header: string[], candidatos: string[]) => {
  const hs = header.map(norm);
  for (const c of candidatos.map(norm)) {
    const i = hs.indexOf(c);
    if (i >= 0) return i;
  }
  for (const c of candidatos.map(norm)) {
    const i = hs.findIndex((h) => h.includes(c));
    if (i >= 0) return i;
  }
  return -1;
};

export type PreviaImportacao = {
  nomeArquivo: string;
  /** linhas com código encontradas na planilha (nada é truncado) */
  linhas: number;
  total: number;
  validos: Material[];
  novos: Material[];
  alterados: { antes: Material; depois: Material }[];
  removidos: Material[];
  erros: { linha: number; motivo: string }[];
  semEndereco: number;
  duplicados: string[];
};

/** Lê a planilha da Base Geral e compara com o que já existe, sem gravar nada. */
export function analisarBaseGeral(
  buffer: ArrayBuffer,
  nomeArquivo: string,
  atuais: Material[],
  skusNoMapa: Set<string>,
): PreviaImportacao {
  const wb = XLSX.read(buffer, { type: "array", cellText: true, raw: false });
  const sheetName = wb.SheetNames[0]!;
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(wb.Sheets[sheetName]!, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: false,
  });
  const iHeader = rows.findIndex((r) => acharCol((r ?? []).map(clean), ["codmaterial", "codigomaterial", "sku"]) >= 0);
  if (iHeader < 0) throw new Error("Não encontrei a coluna de código do material nesta planilha.");
  const header = (rows[iHeader] ?? []).map(clean);

  const iSku = acharCol(header, ["codmaterial", "codigomaterial", "sku", "codigo"]);
  const iDesc = acharCol(header, ["descmaterial", "descricaomaterial", "descricao", "material"]);
  const iEstoque = acharCol(header, ["totalfisico", "totaldisponivel", "estoque", "saldo", "quantidade"]);

  let linhasComCodigo = 0;
  const erros: PreviaImportacao["erros"] = [];
  const duplicados: string[] = [];
  const mapa = new Map<string, Material>();

  for (let r = iHeader + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const bruto = clean(row[iSku]);
    if (!bruto) continue;
    linhasComCodigo++;
    const sku = normalizarSku(bruto);
    if (!/^\d{5}$/.test(sku)) {
      erros.push({ linha: r + 1, motivo: `SKU inválido: "${bruto}"` });
      continue;
    }
    const descricao = iDesc >= 0 ? clean(row[iDesc]) : "";
    if (!descricao) erros.push({ linha: r + 1, motivo: `SKU ${sku} sem descrição` });
    const estoqueTxt = iEstoque >= 0 ? clean(row[iEstoque]).replace(/\./g, "").replace(",", ".") : "";
    const estoque = estoqueTxt === "" || Number.isNaN(Number(estoqueTxt)) ? null : Number(estoqueTxt);

    const extra: Record<string, string> = {};
    header.forEach((h, i) => {
      if (!h || i === iSku || i === iDesc) return;
      const v = clean(row[i]);
      if (v) extra[h] = v;
    });

    if (mapa.has(sku)) duplicados.push(sku);
    mapa.set(sku, { sku, descricao, estoque, extra });
  }

  const validos = [...mapa.values()].sort((a, b) => a.sku.localeCompare(b.sku));
  const antesPorSku = new Map(atuais.map((m) => [m.sku, m]));
  const novos = validos.filter((m) => !antesPorSku.has(m.sku));
  const alterados = validos
    .filter((m) => {
      const a = antesPorSku.get(m.sku);
      return a && (a.descricao !== m.descricao || a.estoque !== m.estoque);
    })
    .map((m) => ({ antes: antesPorSku.get(m.sku)!, depois: m }));
  const novosSkus = new Set(validos.map((m) => m.sku));
  const removidos = atuais.filter((m) => !novosSkus.has(m.sku));

  return {
    nomeArquivo,
    linhas: linhasComCodigo,
    total: validos.length + erros.length,
    validos,
    novos,
    alterados,
    removidos,
    erros,
    semEndereco: validos.filter((m) => !skusNoMapa.has(m.sku)).length,
    duplicados: [...new Set(duplicados)],
  };
}

const pedacos = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/** Grava a Base Geral no banco central (e no cache offline) após a confirmação. */
export async function confirmarImportacao(
  previa: PreviaImportacao,
  onProgresso?: (feitos: number, total: number) => void,
): Promise<void> {
  let feitos = 0;
  for (const lote of pedacos(previa.validos, 500)) {
    const { error } = await supabase.from("produtos").upsert(
      lote.map((m) => ({
        sku: m.sku,
        descricao: m.descricao,
        estoque: m.estoque,
        dados_extra: m.extra as never,
        updated_at: new Date().toISOString(),
      })),
    );
    if (error) throw new Error(`Falha ao gravar materiais: ${error.message}`);
    feitos += lote.length;
    onProgresso?.(feitos, previa.validos.length);
  }

  await supabase.from("importacoes").insert({
    tipo_base: "base_geral",
    nome_arquivo: previa.nomeArquivo,
    total_registros: previa.total,
    validos: previa.validos.length,
    alteracoes: previa.alterados.length,
    novos: previa.novos.length,
    removidos: previa.removidos.length,
    erros: previa.erros.length,
    status: "confirmada",
  });

  await idbSet(K_MATERIAIS, previa.validos);
  await registrarFonte("base_geral", {
    nomeArquivo: previa.nomeArquivo,
    resumo: {
      registros: previa.validos.length,
      novos: previa.novos.length,
      alterados: previa.alterados.length,
      erros: previa.erros.length,
    },
  });
}

/** Cache offline primeiro; em seguida tenta atualizar a partir do banco. */
export async function carregarMateriais(
  aoLerCache?: (materiais: Material[]) => void,
): Promise<Material[]> {
  await garantirFontes();
  if (!fonteAtiva("base_geral")) {
    aoLerCache?.([]);
    return [];
  }
  const local = ((await idbGet(K_MATERIAIS)) as Material[] | undefined) ?? [];
  // Publica o cache antes de consultar todas as páginas do banco central.
  aoLerCache?.(local);
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;
  try {
    const out: Material[] = [];
    // O banco devolve no máximo 1.000 linhas por requisição: avançamos pela
    // quantidade REALMENTE recebida e só paramos quando não vem mais nada.
    // (não existe limite de 1.000 produtos — a base pode ter dezenas de milhares)
    const passo = 1000;
    for (let de = 0; ; ) {
      const { data, error } = await supabase
        .from("produtos")
        .select("sku, descricao, estoque")
        .order("sku")
        .range(de, de + passo - 1);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      for (const r of data)
        out.push({
          sku: r.sku,
          descricao: r.descricao ?? "",
          estoque: r.estoque == null ? null : Number(r.estoque),
          extra: {},
        });
      de += data.length;
      if (data.length < passo) break;
    }
    if (out.length) {
      await idbSet(K_MATERIAIS, out);
      return out;
    }
  } catch {
    // sem rede ou banco indisponível: segue com o cache
  }
  return local;
}

export type RegistroImportacao = {
  id: string;
  tipo_base: string;
  nome_arquivo: string;
  total_registros: number;
  validos: number;
  novos: number;
  alteracoes: number;
  removidos: number;
  erros: number;
  created_at: string;
};

export async function historicoImportacoes(): Promise<RegistroImportacao[]> {
  const { data } = await supabase
    .from("importacoes")
    .select("id, tipo_base, nome_arquivo, total_registros, validos, novos, alteracoes, removidos, erros, created_at")
    .order("created_at", { ascending: false })
    .limit(30);
  return (data as RegistroImportacao[]) ?? [];
}
