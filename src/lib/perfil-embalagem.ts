import { supabase } from "@/integrations/supabase/client";

export type PerfilEmbalagem = {
  sku: string;
  altura: "alta" | "baixa";
  peso: "pesada" | "leve";
  updated_at?: string;
};

export async function carregarPerfisEmbalagem(): Promise<PerfilEmbalagem[]> {
  const { data, error } = await supabase
    .from("caixas_fechadas_perfil_embalagem")
    .select("sku,altura,peso,updated_at")
    .order("sku");
  if (error) throw new Error(error.message);
  return (data ?? []) as PerfilEmbalagem[];
}

export async function salvarPerfilEmbalagem(perfil: Pick<PerfilEmbalagem, "sku" | "altura" | "peso">): Promise<PerfilEmbalagem> {
  const { data, error } = await supabase
    .from("caixas_fechadas_perfil_embalagem")
    .upsert({ ...perfil, updated_at: new Date().toISOString() }, { onConflict: "sku" })
    .select("sku,altura,peso,updated_at")
    .single();
  if (error) throw new Error(error.message);
  return data as PerfilEmbalagem;
}
