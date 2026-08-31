/**
 * LAYOUT INTERNO / SUBENDEREÇAMENTO (Nível 2 do VD ROCCO).
 *
 * Uma posição física oficial (Rua → Rack → Linha → Coluna) pode conter vários
 * espaços menores. O layout interno cria uma grade dentro dessa posição
 * (ex.: 3 linhas × 4 colunas → A1..C4) e cada subposição pode receber um SKU.
 *
 * O subendereço pertence ao VD ROCCO: a posição oficial da planilha continua
 * sendo a posição principal e NADA aqui altera a planilha, a menos que o
 * layout esteja marcado como SINCRONIZAR COM PLANILHA — e mesmo assim apenas
 * o SKU da primeira subposição ocupada representa a posição oficial.
 */
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { useAuth } from "./auth";

/**
 * Subposição da Linha de Separação. NÃO existe quantidade de caixas aqui:
 * caixas são exclusivas do Porta-Palete.
 */
export type SubPosicao = { id: string; sku: string };

export type LayoutInterno = {
  id: string;
  posicaoId: string;
  endereco: string;
  rua: string | null;
  rack: string | null;
  linha: string | null;
  coluna: string | null;
  linhas: number;
  colunas: number;
  sincronizar: boolean;
  subposicoes: SubPosicao[];
};

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Identificadores das subposições: A1, A2… B1, B2… (linha = letra). */
export function rotulosSub(linhas: number, colunas: number): string[] {
  const out: string[] = [];
  for (let l = 0; l < linhas; l += 1)
    for (let c = 0; c < colunas; c += 1) out.push(`${LETRAS[l] ?? `L${l + 1}`}${c + 1}`);
  return out;
}

export const subendereco = (l: LayoutInterno, sub: string) => `${l.endereco} → ${sub}`;

const normalizarSubs = (v: unknown): SubPosicao[] => {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => x as Partial<SubPosicao>)
    .filter((x) => typeof x?.id === "string" && typeof x?.sku === "string")
    .map((x) => ({ id: x.id as string, sku: x.sku as string, caixas: Math.max(1, Number(x.caixas) || 1) }));
};

type Linha = {
  id: string;
  posicao_id: string;
  endereco: string;
  rua: string | null;
  rack: string | null;
  linha: string | null;
  coluna: string | null;
  linhas: number;
  colunas: number;
  sincronizar: boolean;
  subposicoes: unknown;
};

const mapear = (r: Linha): LayoutInterno => ({
  id: r.id,
  posicaoId: r.posicao_id,
  endereco: r.endereco,
  rua: r.rua,
  rack: r.rack,
  linha: r.linha,
  coluna: r.coluna,
  linhas: r.linhas,
  colunas: r.colunas,
  sincronizar: r.sincronizar,
  subposicoes: normalizarSubs(r.subposicoes),
});

const CAMPOS =
  "id, posicao_id, endereco, rua, rack, linha, coluna, linhas, colunas, sincronizar, subposicoes";

export async function listarLayouts(): Promise<LayoutInterno[]> {
  const { data, error } = await supabase.from("layouts_internos").select(CAMPOS).order("endereco");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapear(r as Linha));
}

export async function criarLayout(entrada: {
  posicaoId: string;
  endereco: string;
  rua: string | null;
  rack: string | null;
  linha: string | null;
  coluna: string | null;
  linhas: number;
  colunas: number;
  sincronizar: boolean;
}): Promise<LayoutInterno> {
  const { usuario, perfil } = useAuth.getState();
  const { data, error } = await supabase
    .from("layouts_internos")
    .insert({
      posicao_id: entrada.posicaoId,
      endereco: entrada.endereco,
      rua: entrada.rua,
      rack: entrada.rack,
      linha: entrada.linha,
      coluna: entrada.coluna,
      linhas: entrada.linhas,
      colunas: entrada.colunas,
      sincronizar: entrada.sincronizar,
      subposicoes: [] as never,
      user_id: usuario?.id ?? null,
      usuario_nome: perfil?.nome || perfil?.email || "",
    })
    .select(CAMPOS)
    .single();
  if (error) throw new Error(error.message);
  registrarAuditoria({
    tipo: "administracao",
    acao: `LAYOUT INTERNO CRIADO — ${entrada.linhas}×${entrada.colunas}`,
    para: entrada.endereco,
    detalhes: { sincronizar: entrada.sincronizar },
  });
  return mapear(data as Linha);
}

export async function salvarLayout(l: LayoutInterno): Promise<void> {
  const { error } = await supabase
    .from("layouts_internos")
    .update({
      linhas: l.linhas,
      colunas: l.colunas,
      sincronizar: l.sincronizar,
      subposicoes: l.subposicoes as never,
    })
    .eq("id", l.id);
  if (error) throw new Error(error.message);
}

export async function excluirLayout(l: LayoutInterno): Promise<void> {
  const { error } = await supabase.from("layouts_internos").delete().eq("id", l.id);
  if (error) throw new Error(error.message);
  registrarAuditoria({
    tipo: "administracao",
    acao: "LAYOUT INTERNO EXCLUÍDO",
    de: l.endereco,
  });
}

/** Redimensiona mantendo os SKUs cujas subposições continuam existindo. */
export function redimensionar(l: LayoutInterno, linhas: number, colunas: number): LayoutInterno {
  const validos = new Set(rotulosSub(linhas, colunas));
  return {
    ...l,
    linhas,
    colunas,
    subposicoes: l.subposicoes.filter((s) => validos.has(s.id)),
  };
}

/** Grava (ou soma caixas) um SKU numa subposição. */
export function gravarSub(l: LayoutInterno, sub: string, sku: string): LayoutInterno {
  const atual = l.subposicoes.find((s) => s.id === sub);
  if (atual && atual.sku === sku)
    return {
      ...l,
      subposicoes: l.subposicoes.map((s) => (s.id === sub ? { ...s, caixas: s.caixas + 1 } : s)),
    };
  const resto = l.subposicoes.filter((s) => s.id !== sub);
  return { ...l, subposicoes: [...resto, { id: sub, sku, caixas: 1 }] };
}

export function limparSub(l: LayoutInterno, sub: string): LayoutInterno {
  return { ...l, subposicoes: l.subposicoes.filter((s) => s.id !== sub) };
}

export function ajustarCaixas(l: LayoutInterno, sub: string, delta: number): LayoutInterno {
  const alvo = l.subposicoes.find((s) => s.id === sub);
  if (!alvo) return l;
  const caixas = alvo.caixas + delta;
  if (caixas <= 0) return limparSub(l, sub);
  return { ...l, subposicoes: l.subposicoes.map((s) => (s.id === sub ? { ...s, caixas } : s)) };
}
