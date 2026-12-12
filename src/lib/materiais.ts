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
import type { Json } from "@/integrations/supabase/types";
import { useAuth } from "./auth";
import { normalizarSku } from "./sku";
import { fonteAtiva, garantirFontes, registrarFonte } from "./fontes";

export const K_MATERIAIS = "end.materiais";

export type Material = {
  sku: string;
  descricao: string;
  estoque: number | null;
  unidades_por_caixa?: number | null;
  extra: Record<string, string>;
};

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
const valorExtra = (extra: Record<string, string>, chave: string) => {
  const alvo = norm(chave);
  const entrada = Object.entries(extra).find(([k]) => norm(k) === alvo);
  return entrada?.[1]?.trim() ?? "";
};

const numeroPlanilha = (valor: string): number | null => {
  if (!valor.trim()) return null;
  const normalizado = valor.trim().replace(/\./g, "").replace(",", ".");
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : null;
};

/** Total físico da Base Geral prevalece sobre qualquer saldo antigo do cadastro. */
export function estoqueFisicoBase(material: Material): number | null {
  const fisico = numeroPlanilha(valorExtra(material.extra ?? {}, "Total físico"));
  return fisico ?? material.estoque;
};

const normalizarMaterialCarregado = (material: Material): Material => ({
  ...material,
  extra: material.extra ?? {},
  estoque: estoqueFisicoBase(material),
});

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
): Promise<string> {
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

  const novosComEstoque =
    previa.novos.filter((m) => (m.estoque ?? 0) > 0).length +
    previa.alterados.filter(({ antes, depois }) => (antes.estoque ?? 0) <= 0 && (depois.estoque ?? 0) > 0).length;
  const importacaoId = crypto.randomUUID();
  const { usuario, perfil } = useAuth.getState();
  const { error: erroHistorico } = await supabase.from("importacoes").insert({
    id: importacaoId,
    user_id: usuario?.id ?? null,
    usuario_nome: perfil?.nome || perfil?.email || usuario?.email || "",
    tipo_base: "base_geral",
    nome_arquivo: previa.nomeArquivo,
    total_registros: previa.total,
    validos: previa.validos.length,
    alteracoes: previa.alterados.length,
    novos: novosComEstoque,
    removidos: previa.removidos.length,
    erros: previa.erros.length,
    status: "confirmada",
  });
  if (erroHistorico) throw new Error(`Falha ao registrar a importação: ${erroHistorico.message}`);

  await idbSet(K_MATERIAIS, previa.validos);
  await registrarFonte("base_geral", {
    nomeArquivo: previa.nomeArquivo,
    resumo: {
      registros: previa.validos.length,
      novos: novosComEstoque,
      alterados: previa.alterados.length,
      erros: previa.erros.length,
    },
  });
  return importacaoId;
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
  const localBruto = ((await idbGet(K_MATERIAIS)) as Material[] | undefined) ?? [];
  const local = localBruto.map(normalizarMaterialCarregado);
  // Publica o cache antes de consultar todas as páginas do banco central.
  aoLerCache?.(local);
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;
  try {
    // Descobre o total uma única vez e busca as páginas em paralelo limitado.
    // A implementação antiga fazia 1 requisição por 1.000 SKUs, em série:
    // em bases grandes isso multiplicava a latência de abertura da Pesquisa.
    const passo = 1000;
    const concorrencia = 5;
    const { count, error: erroContagem } = await supabase
      .from("produtos")
      .select("sku", { count: "exact", head: true });
    if (erroContagem) throw new Error(erroContagem.message);

    const total = count ?? 0;
    if (total === 0) {
      await idbSet(K_MATERIAIS, []);
      return [];
    }

    const paginas = Array.from(
      { length: Math.ceil(total / passo) },
      (_, i) => i * passo,
    );
    const linhas: { sku: string; descricao: string | null; estoque: number | null; dados_extra: Json | null; unidades_por_caixa: number | null }[] = [];

    // No máximo cinco consultas simultâneas: reduz o tempo sem sobrecarregar
    // o Supabase nem disparar dezenas de requisições de uma só vez.
    for (let i = 0; i < paginas.length; i += concorrencia) {
      const lote = paginas.slice(i, i + concorrencia);
      const respostas = await Promise.all(
        lote.map((de) =>
          supabase
            .from("produtos")
            .select("sku, descricao, estoque, dados_extra, unidades_por_caixa")
            .order("sku")
            .range(de, de + passo - 1),
        ),
      );
      for (const resposta of respostas) {
        if (resposta.error) throw new Error(resposta.error.message);
        if (resposta.data) linhas.push(...resposta.data);
      }
    }

    const out: Material[] = linhas.map((r) =>
      normalizarMaterialCarregado({
        sku: r.sku,
        descricao: r.descricao ?? "",
        estoque: r.estoque == null ? null : Number(r.estoque),
        unidades_por_caixa: r.unidades_por_caixa == null ? null : Number(r.unidades_por_caixa),
        extra: (r.dados_extra ?? {}) as Record<string, string>,
      }),
    );

    // Não publica uma carga incompleta: se houver divergência de paginação,
    // preserva o cache anterior e deixa a próxima abertura tentar novamente.
    if (out.length !== total) throw new Error("A Base Geral foi recebida incompleta.");
    await idbSet(K_MATERIAIS, out);
    return out;
  } catch {
    // Sem rede, banco indisponível ou paginação incompleta: usa o cache local.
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
  usuario_nome?: string | null;
};

export async function historicoImportacoes(): Promise<RegistroImportacao[]> {
  const { data } = await supabase
    .from("importacoes")
    .select("id, tipo_base, nome_arquivo, total_registros, validos, novos, alteracoes, removidos, erros, created_at, usuario_nome")
    .order("created_at", { ascending: false })
    .limit(30);
  return (data as RegistroImportacao[]) ?? [];
}
