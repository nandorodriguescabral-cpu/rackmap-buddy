/**
 * Cache de imagens de produto (por SKU).
 *
 * A pesquisa NUNCA consulta site externo: ela lê apenas este cache. A
 * descoberta acontece sob demanda, em segundo plano, e falha em silêncio.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";

const K_IMAGENS = "end.imagens";

export type ImagemProduto = {
  sku: string;
  marca: string;
  nome: string;
  urlPagina: string;
  urlImagem: string;
  fonte: string;
  origem: "auto" | "manual";
  status: "pendente" | "encontrada" | "nao_encontrada";
  verificadoEm: string | null;
};

const mapear = (r: Record<string, unknown>): ImagemProduto => ({
  sku: String(r["sku"]),
  marca: String(r["marca"] ?? ""),
  nome: String(r["nome"] ?? ""),
  urlPagina: String(r["url_pagina"] ?? ""),
  urlImagem: String(r["url_imagem"] ?? ""),
  fonte: String(r["fonte"] ?? ""),
  origem: (r["origem"] as ImagemProduto["origem"]) ?? "auto",
  status: (r["status"] as ImagemProduto["status"]) ?? "pendente",
  verificadoEm: (r["verificado_em"] as string) ?? null,
});

/** Todas as imagens conhecidas, com cache local para uso offline. */
export async function carregarImagens(): Promise<Record<string, ImagemProduto>> {
  const local = ((await idbGet(K_IMAGENS)) as Record<string, ImagemProduto> | undefined) ?? {};
  try {
    const { data, error } = await supabase.from("produto_imagens").select("*").limit(40000);
    if (error || !data) return local;
    const mapa: Record<string, ImagemProduto> = {};
    for (const r of data) mapa[String(r.sku)] = mapear(r as never);
    await idbSet(K_IMAGENS, mapa);
    return mapa;
  } catch {
    return local;
  }
}

/** Imagem definida manualmente pelo administrador — tem prioridade absoluta. */
export async function definirImagemManual(sku: string, url: string) {
  const agora = new Date().toISOString();
  const { error } = await supabase.from("produto_imagens").upsert(
    {
      sku,
      url_imagem: url,
      origem: "manual",
      status: url ? "encontrada" : "nao_encontrada",
      fonte: "manual",
      descoberto_em: agora,
      verificado_em: agora,
    } as never,
    { onConflict: "sku" },
  );
  if (error) throw new Error(error.message);
  registrarAuditoria({
    tipo: "administracao",
    acao: url ? "imagem definida manualmente" : "imagem removida",
    sku,
    para: url || null,
  });
}

export async function removerImagem(sku: string) {
  const { error } = await supabase.from("produto_imagens").delete().eq("sku", sku);
  if (error) throw new Error(error.message);
  registrarAuditoria({ tipo: "administracao", acao: "imagem apagada do cache", sku });
}
