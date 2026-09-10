/**
 * Camada de persistência centralizada (Etapa 1).
 *
 * Regras desta etapa:
 * - O IndexedDB NUNCA é apagado. Ele permanece como cache offline.
 * - Nada é enviado ao banco sem confirmação explícita do usuário.
 * - Um snapshot completo (incluindo os bytes do .xlsx original) é gravado
 *   localmente antes de qualquer envio, tornando a operação reversível.
 */
import { get as idbGet, set as idbSet, keys as idbKeys } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import type { Alteracao, BaseData, Position, Produto, Versao } from "./types";
import { fonteAtiva, garantirFontes } from "./fontes";

/** Chaves do IndexedDB — fonte única, reutilizada pelo store. */
export const K = {
  BASE: "end.base",
  ORIGINAL: "end.original",
  ALT: "end.alteracoes",
  VER: "end.versoes",
  CFG: "end.config",
  /** marca que a migração assistida já foi concluída neste dispositivo */
  MIGRADO: "end.migrado",
  /** fila de alterações feitas offline, aguardando envio */
  FILA: "end.fila",
} as const;

export const BUCKET = "planilhas";
/** id fixo da base de endereçamento das Ruas na tabela `bases` */
export const BASE_ID = "ruas";

type SavedBase = { base: BaseData | null; posicoes: Position[]; produtos: Produto[] } | undefined;

export type ResumoLocal = {
  temDados: boolean;
  posicoes: number;
  produtos: number;
  enderecados: number;
  alteracoes: number;
  versoes: number;
  temArquivo: boolean;
  nomeArquivo: string | null;
};

/** Lê o que existe hoje no dispositivo, sem alterar nada. */
export async function resumoLocal(): Promise<ResumoLocal> {
  const saved = (await idbGet(K.BASE)) as SavedBase;
  const alteracoes = ((await idbGet(K.ALT)) as Alteracao[] | undefined) ?? [];
  const versoes = ((await idbGet(K.VER)) as Versao[] | undefined) ?? [];
  const arquivo = (await idbGet(K.ORIGINAL)) as ArrayBuffer | undefined;
  const posicoes = saved?.posicoes ?? [];
  const produtos = saved?.produtos ?? [];
  const enderecados = posicoes.filter((p) => p.codigo).length;

  return {
    temDados: Boolean(saved?.base) || enderecados > 0 || produtos.length > 0,
    posicoes: posicoes.length,
    produtos: produtos.length,
    enderecados,
    alteracoes: alteracoes.length,
    versoes: versoes.length,
    temArquivo: Boolean(arquivo?.byteLength),
    nomeArquivo: saved?.base?.nomeArquivoOriginal ?? null,
  };
}

/** Snapshot local completo. Nada é removido — apenas uma cópia adicional é criada. */
export async function criarSnapshot(motivo: string): Promise<string> {
  const chave = `end.backup.${new Date().toISOString()}`;
  await idbSet(chave, {
    motivo,
    criadoEm: new Date().toISOString(),
    base: await idbGet(K.BASE),
    alteracoes: await idbGet(K.ALT),
    versoes: await idbGet(K.VER),
    config: await idbGet(K.CFG),
    /** bytes originais do .xlsx, preservados integralmente */
    original: await idbGet(K.ORIGINAL),
  });
  return chave;
}

export async function listarSnapshots(): Promise<string[]> {
  const ks = await idbKeys();
  return ks
    .filter((k): k is string => typeof k === "string" && k.startsWith("end.backup."))
    .sort()
    .reverse();
}

const pedacos = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

export type PassoMigracao = { etapa: string; detalhe?: string };
export type RelatorioMigracao = {
  ok: boolean;
  snapshot: string;
  local: ResumoLocal;
  posicoesNoBanco: number;
  produtosNoBanco: number;
  enderecadosNoBanco: number;
  arquivoEnviado: boolean;
  divergencias: string[];
};

export const linhaPosicao = (p: Position) => ({
  id: p.id,
  estacao: p.estacao,
  rack: p.rack,
  linha: p.linha,
  coluna: p.coluna,
  sheet_row: p.sheetRow,
  sku: p.codigo,
  // capacidade física real — sincronizada entre todos os dispositivos
  status: p.status ?? "livre",
});

/**
 * Migração assistida: snapshot -> arquivo -> produtos -> posições -> validação.
 * Qualquer falha interrompe o processo com os dados locais intactos.
 */
export async function migrarParaNuvem(
  onPasso: (p: PassoMigracao) => void,
): Promise<RelatorioMigracao> {
  onPasso({ etapa: "Criando backup local" });
  const snapshot = await criarSnapshot("migracao-etapa-1");

  const local = await resumoLocal();
  const saved = (await idbGet(K.BASE)) as SavedBase;
  const base = saved?.base ?? null;
  const posicoes = saved?.posicoes ?? [];
  const produtos = saved?.produtos ?? [];

  // 1. Planilha original — bytes preservados exatamente como importados.
  let arquivoEnviado = false;
  const bytes = (await idbGet(K.ORIGINAL)) as ArrayBuffer | undefined;
  if (bytes?.byteLength && base) {
    onPasso({ etapa: "Enviando planilha original", detalhe: base.nomeArquivoOriginal });
    const caminho = `original/${BASE_ID}.xlsx`;
    const { error } = await supabase.storage.from(BUCKET).upload(caminho, bytes, {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      upsert: true,
    });
    if (error) throw new Error(`Falha ao enviar a planilha original: ${error.message}`);
    arquivoEnviado = true;

    const { error: eBase } = await supabase.from("bases").upsert({
      id: BASE_ID,
      nome_arquivo: base.nomeArquivoOriginal,
      storage_path: caminho,
      sheet_name: base.sheetName,
      codigo_col: base.codigoColLetter,
      header_row: base.headerRow,
    });
    if (eBase) throw new Error(`Falha ao registrar a planilha base: ${eBase.message}`);
  }

  // 2. Produtos
  if (produtos.length) {
    let feitos = 0;
    for (const lote of pedacos(produtos, 500)) {
      const { error } = await supabase
        .from("produtos")
        .upsert(lote.map((p) => ({ sku: p.codigo, descricao: p.descricao ?? "" })));
      if (error) throw new Error(`Falha ao enviar produtos: ${error.message}`);
      feitos += lote.length;
      onPasso({ etapa: "Enviando produtos", detalhe: `${feitos}/${produtos.length}` });
    }
  }

  // 3. Posições (identificador Rua|Rack-Linha-Coluna preservado)
  if (posicoes.length) {
    let feitos = 0;
    for (const lote of pedacos(posicoes, 500)) {
      const { error } = await supabase.from("posicoes").upsert(lote.map(linhaPosicao));
      if (error) throw new Error(`Falha ao enviar posições: ${error.message}`);
      feitos += lote.length;
      onPasso({ etapa: "Enviando posições", detalhe: `${feitos}/${posicoes.length}` });
    }
  }

  // 4. Versão de referência no banco (backup consultável do estado migrado)
  onPasso({ etapa: "Registrando versão de backup" });
  const alteracoes = ((await idbGet(K.ALT)) as Alteracao[] | undefined) ?? [];
  const versoes = ((await idbGet(K.VER)) as Versao[] | undefined) ?? [];
  const config = (await idbGet(K.CFG)) ?? {};
  await supabase.from("versoes").insert({
    numero: versoes.length + 1,
    descricao: "Migração inicial do dispositivo para o banco central",
    snapshot: { origem: "indexeddb", local, alteracoes, versoes, config } as never,
  });

  // 5. Validação
  onPasso({ etapa: "Validando dados migrados" });
  const validacao = await validarMigracao(local);

  if (validacao.ok) await idbSet(K.MIGRADO, { em: new Date().toISOString(), snapshot });

  return { ...validacao, snapshot, local, arquivoEnviado };
}

async function contar(tabela: "posicoes" | "produtos", filtro?: "ocupadas") {
  let q = supabase.from(tabela).select("*", { count: "exact", head: true });
  if (filtro === "ocupadas") q = q.not("sku", "is", null);
  const { count, error } = await q;
  if (error) throw new Error(`Falha ao validar ${tabela}: ${error.message}`);
  return count ?? 0;
}

/** Confere se o banco tem tudo o que o dispositivo tem. Não apaga nada. */
export async function validarMigracao(local: ResumoLocal) {
  const posicoesNoBanco = await contar("posicoes");
  const produtosNoBanco = await contar("produtos");
  const enderecadosNoBanco = await contar("posicoes", "ocupadas");

  const divergencias: string[] = [];
  if (posicoesNoBanco < local.posicoes)
    divergencias.push(`Posições: ${local.posicoes} no aparelho, ${posicoesNoBanco} no banco.`);
  if (produtosNoBanco < local.produtos)
    divergencias.push(`Produtos: ${local.produtos} no aparelho, ${produtosNoBanco} no banco.`);
  if (enderecadosNoBanco < local.enderecados)
    divergencias.push(
      `Endereçamentos: ${local.enderecados} no aparelho, ${enderecadosNoBanco} no banco.`,
    );

  return {
    ok: divergencias.length === 0,
    posicoesNoBanco,
    produtosNoBanco,
    enderecadosNoBanco,
    divergencias,
  };
}

export type EstadoNuvem = {
  /** o banco já possui dados de endereçamento */
  temDados: boolean;
  posicoes: number;
  produtos: number;
};

export async function estadoNuvem(): Promise<EstadoNuvem> {
  const posicoes = await contar("posicoes");
  const produtos = await contar("produtos");
  return { temDados: posicoes > 0, posicoes, produtos };
}

export async function jaMigrado(): Promise<boolean> {
  return Boolean(await idbGet(K.MIGRADO));
}

/** Lê o mapa a partir do banco (fonte principal). Usado pela sincronização. */
/** Lê o mapa a partir do banco (fonte principal). Usado pela sincronização. */
export async function puxarDaNuvem(): Promise<{
  posicoes: Position[];
  base: Pick<BaseData, "nomeArquivoOriginal" | "sheetName" | "codigoColLetter" | "headerRow"> | null;
}> {
  // Endereçamento apagado/não importado => o mapa fica vazio. Nada de dado antigo.
  await garantirFontes();
  if (!fonteAtiva("enderecamento")) return { posicoes: [], base: null };

  const linhas: Position[] = [];
  // o banco devolve no máximo 1.000 linhas por requisição
  const passo = 1000;
  for (let de = 0; ; ) {
    const { data, error } = await supabase
      .from("posicoes")
      .select("id, estacao, rack, linha, coluna, sheet_row, sku, status")
      .order("id")
      .range(de, de + passo - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    for (const r of data)
      linhas.push({
        id: r.id,
        label: r.id.includes("|") ? r.id.split("|")[1]! : r.id,
        rack: r.rack,
        linha: r.linha,
        coluna: r.coluna,
        estacao: r.estacao,
        sheetRow: r.sheet_row ?? 0,
        codigo: r.sku,
        status: r.status === "cheia" ? "cheia" : r.status === "ocupada" ? "ocupada" : "livre",
      });
    de += data.length;
    if (data.length < passo) break;
  }
  const { data: base } = await supabase.from("bases").select("*").eq("id", BASE_ID).maybeSingle();

  return {
    posicoes: linhas,
    base: base
      ? {
          nomeArquivoOriginal: base.nome_arquivo,
          sheetName: base.sheet_name,
          codigoColLetter: base.codigo_col,
          headerRow: base.header_row,
        }
      : null,
  };
}

/**
 * Baixa os bytes da planilha original guardada na nuvem, para que a exportação
 * funcione em qualquer dispositivo preservando a formatação.
 */
export async function baixarOriginal(): Promise<ArrayBuffer | null> {
  await garantirFontes();
  if (!fonteAtiva("enderecamento")) return null;
  const { data: base } = await supabase
    .from("bases")
    .select("storage_path")
    .eq("id", BASE_ID)
    .maybeSingle();
  if (!base?.storage_path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(base.storage_path);
  if (error || !data) return null;
  const buf = await data.arrayBuffer();
  await idbSet(K.ORIGINAL, buf); // reabastece o cache offline
  return buf;
}
