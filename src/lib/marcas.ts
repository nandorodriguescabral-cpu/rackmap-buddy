/**
 * Identificação de marca/linha do produto.
 *
 * Camada ADICIONAL: nunca bloqueia bipagem, endereçamento, pesquisa ou mapa.
 * Prioridade: classificação salva no banco → regras configuráveis → IA em
 * segundo plano → revisão manual.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import type { Material } from "./materiais";

export const K_MARCAS = "end.marcas";
export const K_SELOS = "end.selos";

export type Marca = {
  id: string;
  nome: string;
  selo: string;
  palavras: string[];
  prioridade: number;
  ativa: boolean;
};

export type Confianca = "alta" | "media" | "baixa";
export type Metodo = "regra" | "ia" | "manual";

export type Classificacao = {
  sku: string;
  marcaId: string | null;
  nome: string;
  selo: string;
  confianca: Confianca;
  metodo: Metodo;
  descricao: string;
  revisado: boolean;
};

export const SELO_DESCONHECIDO = "?";

/** minúsculas, sem acento, sem pontuação e sem espaços duplicados */
export const normalizarTexto = (s: string) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export async function carregarMarcas(): Promise<Marca[]> {
  const local = ((await idbGet(K_MARCAS)) as Marca[] | undefined) ?? [];
  try {
    const { data, error } = await supabase
      .from("marcas")
      .select("id, nome, selo, palavras, prioridade, ativa")
      .order("prioridade");
    if (error || !data) return local;
    const marcas: Marca[] = data.map((m) => ({
      id: m.id,
      nome: m.nome,
      selo: m.selo,
      palavras: m.palavras ?? [],
      prioridade: m.prioridade,
      ativa: m.ativa,
    }));
    await idbSet(K_MARCAS, marcas);
    return marcas;
  } catch {
    return local;
  }
}

/**
 * Regras locais. Em caso de conflito vence a MENOR prioridade configurada
 * (ex.: "Make B." antes de "O Boticário"), nunca uma escolha aleatória.
 */
export function classificarPorRegra(
  descricao: string,
  marcas: Marca[],
): { marca: Marca; confianca: Confianca } | null {
  const texto = ` ${normalizarTexto(descricao)} `;
  if (texto.trim().length === 0) return null;
  const achados = marcas
    .filter((m) => m.ativa)
    .map((m) => {
      let melhor: Confianca | null = null;
      for (const p of m.palavras) {
        const alvo = normalizarTexto(p);
        if (!alvo) continue;
        if (texto.includes(` ${alvo} `)) melhor = "alta";
        else if (melhor !== "alta" && texto.includes(alvo)) melhor = "media";
      }
      return melhor ? { marca: m, confianca: melhor } : null;
    })
    .filter((x): x is { marca: Marca; confianca: Confianca } => !!x)
    .sort((a, b) => a.marca.prioridade - b.marca.prioridade);
  return achados[0] ?? null;
}

type LinhaSkuMarca = {
  sku: string;
  marca_id: string | null;
  marca_nome: string;
  selo: string;
  confianca: string;
  metodo: string;
  descricao_analisada: string;
  revisado: boolean;
};

const daLinha = (r: LinhaSkuMarca): Classificacao => ({
  sku: r.sku,
  marcaId: r.marca_id,
  nome: r.marca_nome,
  selo: r.selo || SELO_DESCONHECIDO,
  confianca: (r.confianca as Confianca) ?? "baixa",
  metodo: (r.metodo as Metodo) ?? "regra",
  descricao: r.descricao_analisada ?? "",
  revisado: r.revisado,
});

/** Todas as classificações já salvas (sem limite de 1.000 registros). */
export async function carregarClassificacoes(): Promise<Classificacao[]> {
  const local = ((await idbGet(K_SELOS)) as Classificacao[] | undefined) ?? [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;
  try {
    const out: Classificacao[] = [];
    const passo = 1000;
    for (let de = 0; ; ) {
      const { data, error } = await supabase
        .from("sku_marcas")
        .select("sku, marca_id, marca_nome, selo, confianca, metodo, descricao_analisada, revisado")
        .order("sku")
        .range(de, de + passo - 1);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      out.push(...(data as LinhaSkuMarca[]).map(daLinha));
      de += data.length;
      if (data.length < passo) break;
    }
    await idbSet(K_SELOS, out);
    return out;
  } catch {
    return local;
  }
}

const pedacos = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

export async function gravarClassificacoes(itens: Classificacao[]): Promise<void> {
  for (const lote of pedacos(itens, 500)) {
    const { error } = await supabase.from("sku_marcas").upsert(
      lote.map((c) => ({
        sku: c.sku,
        marca_id: c.marcaId,
        marca_nome: c.nome,
        selo: c.selo,
        confianca: c.confianca,
        metodo: c.metodo,
        descricao_analisada: c.descricao,
        revisado: c.revisado,
      })),
    );
    if (error) throw new Error(error.message);
  }
}

export type ResumoClassificacao = {
  classificados: number;
  pendentes: number;
  revisao: number;
};

/**
 * Reavalia SKUs sem classificação ou cuja DESCRIÇÃO MUDOU.
 * Não consulta nada de novo para SKUs já classificados e inalterados.
 */
export async function classificarPendentes(
  materiais: Material[],
  marcas: Marca[],
  atuais: Classificacao[],
  opcoes?: { usarIA?: boolean; forcar?: boolean },
): Promise<{ atualizadas: Classificacao[]; semMarca: Material[] }> {
  const porSku = new Map(atuais.map((c) => [c.sku, c]));
  const atualizadas: Classificacao[] = [];
  const semMarca: Material[] = [];

  for (const m of materiais) {
    const atual = porSku.get(m.sku);
    const mudou = atual && normalizarTexto(atual.descricao) !== normalizarTexto(m.descricao);
    if (atual && atual.revisado && !mudou) continue;
    if (atual && !mudou && !opcoes?.forcar) {
      if (atual.selo === SELO_DESCONHECIDO) semMarca.push(m);
      continue;
    }
    const achado = classificarPorRegra(m.descricao, marcas);
    if (achado) {
      atualizadas.push({
        sku: m.sku,
        marcaId: achado.marca.id,
        nome: achado.marca.nome,
        selo: achado.marca.selo,
        confianca: achado.confianca,
        metodo: "regra",
        descricao: m.descricao,
        revisado: false,
      });
    } else {
      semMarca.push(m);
      if (!atual || mudou)
        atualizadas.push({
          sku: m.sku,
          marcaId: null,
          nome: "",
          selo: SELO_DESCONHECIDO,
          confianca: "baixa",
          metodo: "regra",
          descricao: m.descricao,
          revisado: false,
        });
    }
  }

  if (atualizadas.length) {
    try {
      await gravarClassificacoes(atualizadas);
    } catch {
      // classificação é secundária: falha de rede nunca atrapalha a operação
    }
  }
  return { atualizadas, semMarca };
}

/** Consulta a IA (em segundo plano) só para o que as regras não resolveram. */
export async function classificarComIA(
  pendentes: Material[],
  marcas: Marca[],
  limite = 60,
): Promise<Classificacao[]> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return [];
  const alvo = pendentes.filter((m) => m.descricao).slice(0, limite);
  if (!alvo.length) return [];
  const { classificarMarcasIA } = await import("./marcas.functions");
  const resposta = await classificarMarcasIA({
    data: {
      itens: alvo.map((m) => ({ sku: m.sku, descricao: m.descricao })),
      marcas: marcas.filter((m) => m.ativa).map((m) => ({ nome: m.nome, selo: m.selo })),
    },
  });
  const porNome = new Map(marcas.map((m) => [normalizarTexto(m.nome), m]));
  const porSku = new Map(alvo.map((m) => [m.sku, m]));
  const out: Classificacao[] = [];
  for (const r of resposta.resultados ?? []) {
    const material = porSku.get(r.sku);
    if (!material) continue;
    const marca = porNome.get(normalizarTexto(r.marca ?? ""));
    if (!marca) continue;
    out.push({
      sku: r.sku,
      marcaId: marca.id,
      nome: marca.nome,
      selo: marca.selo,
      confianca: (r.confianca as Confianca) ?? "baixa",
      metodo: "ia",
      descricao: material.descricao,
      revisado: false,
    });
  }
  if (out.length) await gravarClassificacoes(out);
  return out;
}
