/**
 * Regras de marca configuráveis (tabela `marca_regras`).
 * Alterar o prefixo/formato de uma marca não exige mexer no código.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { REGRAS_PADRAO, type RegraMarca } from "./imagens-resolver";

const K_REGRAS = "end.marca_regras";

type Linha = {
  marca: string;
  prefixo: string;
  formato_busca: string;
  dominios: string[] | null;
  pistas: string[] | null;
  prioridade: number;
  ativa: boolean;
};

export async function carregarRegrasMarca(): Promise<RegraMarca[]> {
  const local = ((await idbGet(K_REGRAS)) as RegraMarca[] | undefined) ?? REGRAS_PADRAO;
  try {
    const { data, error } = await supabase
      .from("marca_regras")
      .select("marca, prefixo, formato_busca, dominios, pistas, prioridade, ativa")
      .order("prioridade");
    if (error || !data?.length) return local;
    const regras: RegraMarca[] = (data as Linha[]).map((r) => ({
      marca: r.marca,
      prefixo: r.prefixo ?? "",
      formatoBusca: r.formato_busca || "{SKU}",
      dominios: r.dominios ?? [],
      pistas: r.pistas ?? [],
      prioridade: r.prioridade ?? 100,
      ativa: r.ativa,
    }));
    await idbSet(K_REGRAS, regras);
    return regras;
  } catch {
    return local;
  }
}
