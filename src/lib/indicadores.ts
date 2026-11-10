import { skusDaPosicao } from "./sku";
import { capacidadePosicoes, statusFisico } from "./status-posicao";
/**
 * Indicadores oficiais do VD ROCCO.
 *
 * REGRA FUNDAMENTAL: cadastro ≠ estoque.
 * - A quantidade em estoque vem EXCLUSIVAMENTE da Base Geral de Produtos.
 * - Um SKU cadastrado com quantidade 0 NÃO é pendência de endereçamento.
 * - "Em estoque sem endereço" = quantidade > 0 e sem posição física válida.
 */
import type { Position, Produto } from "./types";
import type { Material } from "./materiais";

export type IndicadoresProdutos = {
  cadastrados: number;
  emEstoque: number;
  semEstoque: number;
  enderecados: number;
  emEstoqueEnderecados: number;
  emEstoqueSemEndereco: number;
  /** % de endereçamento considerando SOMENTE produtos com estoque */
  percEnderecamento: number;
};

export type IndicadoresPosicoes = {
  totais: number;
  ocupadas: number;
  /** marcadas como CHEIA/BLOQUEADA: existem, mas não recebem produto */
  cheias: number;
  livres: number;
  percOcupadas: number;
  percLivres: number;
};

export type IndicadorRua = {
  rua: string;
  total: number;
  ocupadas: number;
  cheias: number;
  livres: number;
  percOcupadas: number;
  percLivres: number;
  /** produtos com estoque endereçados nesta rua */
  produtosComEstoque: number;
};

export const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
export const fmt = (n: number) => n.toLocaleString("pt-BR");
export const fmtPct = (n: number) =>
  `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;

/** Mapa SKU -> estoque, vindo apenas da Base Geral de Produtos. */
export function mapaEstoque(materiais: Material[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of materiais) m.set(x.sku, x.estoque ?? 0);
  return m;
}

export const temEstoque = (sku: string, estoques: Map<string, number>) => (estoques.get(sku) ?? 0) > 0;
const normalizarCampo = (valor: string) =>
  valor.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

const possuiEnderecoNaBase = (material: Material) => {
  const extra = material.extra ?? {};
  const valor = (nome: string) => {
    const chave = normalizarCampo(nome);
    return Object.entries(extra).find(([k]) => normalizarCampo(k) === chave)?.[1]?.trim() ?? "";
  };
  return Boolean(
    valor("Estacao") &&
    valor("Rack") &&
    valor("Linha prod alocado") &&
    valor("Coluna prod alocado"),
  );
};

/**
 * @param extras SKUs endereçados FORA da Linha de Separação (Porta-Palete e
 * subposições do Layout Interno). Sem eles o painel mostrava como pendência
 * produtos que já possuem endereço físico.
 */
export function indicadoresProdutos(
  materiais: Material[],
  posicoes: Position[],
  produtos: Produto[] = [],
  extras: Iterable<string> = [],
): IndicadoresProdutos {
  const estoques = mapaEstoque(materiais);
  const enderecadosSet = new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo)));
  for (const sku of extras) if (sku) enderecadosSet.add(sku);  for (const material of materiais) {
    if (possuiEnderecoNaBase(material)) enderecadosSet.add(material.sku);
  }

  // cadastro = Base Geral; se ela ainda não foi importada, cai para a base de endereçamento
  const cadastroSkus = materiais.length
    ? new Set(materiais.map((m) => m.sku))
    : new Set(produtos.map((p) => p.codigo));

  let emEstoque = 0;
  let emEstoqueEnderecados = 0;
  for (const sku of cadastroSkus) {
    if (!temEstoque(sku, estoques)) continue;
    emEstoque += 1;
    if (enderecadosSet.has(sku)) emEstoqueEnderecados += 1;
  }

  const cadastrados = cadastroSkus.size;
  const emEstoqueSemEndereco = emEstoque - emEstoqueEnderecados;

  return {
    cadastrados,
    emEstoque,
    semEstoque: Math.max(cadastrados - emEstoque, 0),
    enderecados: enderecadosSet.size,
    emEstoqueEnderecados,
    emEstoqueSemEndereco,
    percEnderecamento: pct(emEstoqueEnderecados, emEstoque),
  };
}

/** Capacidade REAL: posição marcada como CHEIA não conta como disponível. */
export function indicadoresPosicoes(posicoes: Position[]): IndicadoresPosicoes {
  const { total: totais, ocupadas, cheias, livres } = capacidadePosicoes(posicoes);
  return {
    totais,
    ocupadas,
    cheias,
    livres,
    percOcupadas: pct(ocupadas, totais),
    percLivres: pct(livres, totais),
  };
}

export function indicadoresPorRua(posicoes: Position[], materiais: Material[]): IndicadorRua[] {
  const estoques = mapaEstoque(materiais);
  const mapa = new Map<string, IndicadorRua>();
  const skusPorRua = new Map<string, Set<string>>();
  for (const p of posicoes) {
    const rua = p.estacao?.trim() || "Sem rua";
    const r =
      mapa.get(rua) ??
      ({
        rua,
        total: 0,
        ocupadas: 0,
        cheias: 0,
        livres: 0,
        percOcupadas: 0,
        percLivres: 0,
        produtosComEstoque: 0,
      } as IndicadorRua);
    r.total += 1;
    if (p.codigo) {
      r.ocupadas += 1;
      const skus = skusPorRua.get(rua) ?? new Set<string>();
      for (const sku of skusDaPosicao(p.codigo)) if (temEstoque(sku, estoques)) skus.add(sku);
      skusPorRua.set(rua, skus);
      r.produtosComEstoque = skus.size;
    } else if (statusFisico(p) === "cheia") r.cheias += 1;
    mapa.set(rua, r);
  }
  return [...mapa.values()]
    .map((r) => ({
      ...r,
      livres: r.total - r.ocupadas - r.cheias,
      percOcupadas: pct(r.ocupadas, r.total),
      percLivres: pct(r.total - r.ocupadas - r.cheias, r.total),
    }))
    .sort((a, b) => a.rua.localeCompare(b.rua, "pt-BR", { numeric: true }));
}
