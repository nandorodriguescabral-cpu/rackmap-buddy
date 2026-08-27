/**
 * Controle das 3 FONTES DE DADOS do VD ROCCO.
 *
 * Regra única e previsível:
 *   IMPORTOU  -> a planilha passa a ser a fonte ATUAL (ativa).
 *   APAGOU    -> a fonte deixa de existir na operação.
 *   NÃO IMPORTOU -> não existe dado operacional.
 *
 * Uma fonte inativa NUNCA volta sozinha: o banco é limpo, o cache local
 * (IndexedDB) é apagado e os carregadores devolvem vazio enquanto a fonte
 * não for reimportada manualmente. Arquivos antigos ficam apenas como
 * histórico/backup — nunca como fonte automática.
 */
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { limparFila } from "./sync";

export type FonteId = "base_geral" | "enderecamento" | "porta_palete";

export const FONTES: FonteId[] = ["base_geral", "enderecamento", "porta_palete"];

export const NOME_FONTE: Record<FonteId, string> = {
  base_geral: "Base Geral",
  enderecamento: "Endereçamento",
  porta_palete: "Porta-Palete",
};

export type Fonte = {
  id: FonteId;
  ativa: boolean;
  nomeArquivo: string;
  importadoEm: string | null;
  resumo: Record<string, string | number>;
};

export type Fontes = Record<FonteId, Fonte>;

const K_FONTES = "end.fontes";

/** chaves de cache local pertencentes a cada fonte */
const CACHE: Record<FonteId, string[]> = {
  base_geral: ["end.materiais"],
  enderecamento: ["end.base", "end.original", "end.fila", "end.alteracoes"],
  porta_palete: ["end.portapalete", "end.portapalete.original"],
};

const vazia = (id: FonteId): Fonte => ({
  id,
  ativa: false,
  nomeArquivo: "",
  importadoEm: null,
  resumo: {},
});

const nenhuma = (): Fontes => ({
  base_geral: vazia("base_geral"),
  enderecamento: vazia("enderecamento"),
  porta_palete: vazia("porta_palete"),
});

let estado: Fontes | null = null;
let promessa: Promise<Fontes> | null = null;

/** Estado atual em memória (usado pelos carregadores para bloquear fontes inativas). */
export const fonteAtiva = (id: FonteId): boolean => estado?.[id]?.ativa ?? false;
export const fontesEmMemoria = (): Fontes => estado ?? nenhuma();

/** Lê o registro das fontes no banco; sem rede usa o último estado conhecido. */
export async function carregarFontes(): Promise<Fontes> {
  const out = nenhuma();
  try {
    const { data, error } = await supabase
      .from("fontes")
      .select("id, ativa, nome_arquivo, importado_em, resumo");
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const id = r.id as FonteId;
      if (!FONTES.includes(id)) continue;
      out[id] = {
        id,
        ativa: r.ativa,
        nomeArquivo: r.nome_arquivo ?? "",
        importadoEm: r.importado_em,
        resumo: (r.resumo as Record<string, string | number>) ?? {},
      };
    }
    await idbSet(K_FONTES, out);
  } catch {
    const local = (await idbGet(K_FONTES)) as Fontes | undefined;
    if (local) Object.assign(out, local);
  }
  estado = out;
  // fonte inativa nunca pode sobreviver no cache do aparelho
  await Promise.all(FONTES.filter((id) => !out[id].ativa).map((id) => limparCacheLocal(id)));
  return out;
}

/** Garante que o estado das fontes foi lido pelo menos uma vez. */
export async function garantirFontes(): Promise<Fontes> {
  if (estado) return estado;
  promessa ??= carregarFontes().finally(() => {
    promessa = null;
  });
  return promessa;
}

async function limparCacheLocal(id: FonteId) {
  await Promise.all(CACHE[id].map((k) => idbDel(k)));
}

/** Marca uma planilha como fonte ATUAL/ATIVA depois de uma importação confirmada. */
export async function registrarFonte(
  id: FonteId,
  dados: {
    nomeArquivo: string;
    storagePath?: string;
    sheetName?: string;
    codigoCol?: string;
    headerRow?: number;
    resumo?: Record<string, string | number>;
  },
): Promise<void> {
  const { data: sessao } = await supabase.auth.getUser();
  const { error } = await supabase.from("fontes").upsert({
    id,
    ativa: true,
    nome_arquivo: dados.nomeArquivo,
    storage_path: dados.storagePath ?? "",
    sheet_name: dados.sheetName ?? "",
    codigo_col: dados.codigoCol ?? "",
    header_row: dados.headerRow ?? 1,
    resumo: (dados.resumo ?? {}) as never,
    importado_por: sessao.user?.id ?? null,
    importado_em: new Date().toISOString(),
  });
  if (error) throw new Error(`Falha ao registrar a fonte: ${error.message}`);
  await carregarFontes();
}

/**
 * Apaga DEFINITIVAMENTE os dados operacionais fornecidos por uma planilha.
 * O histórico, a auditoria e os usuários permanecem intactos.
 */
export async function apagarFonte(id: FonteId): Promise<void> {
  if (id === "base_geral") {
    const { error: e1 } = await supabase.from("sku_marcas").delete().neq("sku", "");
    if (e1 && !/permission|policy/i.test(e1.message)) throw new Error(e1.message);
    const { error } = await supabase.from("produtos").delete().neq("sku", "");
    if (error) throw new Error(error.message);
  }

  if (id === "enderecamento") {
    const { error } = await supabase.from("posicoes").delete().neq("id", "");
    if (error) throw new Error(error.message);
    await supabase.from("bases").delete().eq("id", "ruas");
  }

  if (id === "porta_palete") {
    const { error: e1 } = await supabase.from("pp_itens").delete().neq("posicao_id", "");
    if (e1) throw new Error(e1.message);
    const { error } = await supabase.from("pp_posicoes").delete().neq("id", "");
    if (error) throw new Error(error.message);
    await supabase.from("bases").delete().eq("id", "porta_palete");
  }

  const { error } = await supabase
    .from("fontes")
    .update({
      ativa: false,
      nome_arquivo: "",
      storage_path: "",
      sheet_name: "",
      codigo_col: "",
      header_row: 1,
      resumo: {} as never,
      importado_em: null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);

  await limparCacheLocal(id);
  if (id === "enderecamento") await limparFila();
  registrarAuditoria({
    tipo: "importacao",
    acao: `PLANILHA APAGADA — ${NOME_FONTE[id]}`,
    detalhes: { fonte: id },
  });
  await carregarFontes();
}
