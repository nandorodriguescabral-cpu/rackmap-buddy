/**
 * Pesquisa inteligente de produtos.
 *
 * IMPORTANTE: esta camada é usada SOMENTE na PESQUISA. A bipagem continua
 * determinística (ver `src/lib/sku.ts`) — nenhuma aproximação daqui pode
 * escolher um SKU durante o endereçamento.
 *
 * A descrição original da planilha NUNCA é alterada: montamos apenas um
 * índice interno com tokens, expansões de abreviações e sinônimos.
 */

/** minúsculas, sem acento, sem pontuação. */
export const normalizarTexto = (s: string): string =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Abreviações usadas na própria base. Não é uma lista fechada: além dela o
 * sistema reconhece automaticamente qualquer abreviação por prefixo
 * (BAT ↔ BATOM, HIDRA ↔ HIDRATANTE, DESO ↔ DESODORANTE...).
 */
const ABREVIACOES: Record<string, string> = {
  bat: "batom",
  liq: "liquido",
  mat: "matte",
  hid: "hidratante",
  hidr: "hidratante",
  corp: "corporal",
  sab: "sabonete",
  sh: "shampoo",
  cond: "condicionador",
  des: "desodorante",
  deso: "desodorante",
  perf: "perfume",
  col: "colonia",
  fem: "feminino",
  masc: "masculino",
  ref: "refil",
  cr: "creme",
  crm: "creme",
  loc: "locao",
  esm: "esmalte",
  gel: "gel",
  antitransp: "antitranspirante",
  inf: "infantil",
  kit: "kit",
  emb: "embalagem",
};

/** Termos relacionados (usados com peso menor para não poluir o resultado). */
const SINONIMOS: string[][] = [
  ["hidratante", "creme", "locao", "hidratacao", "nutritivo"],
  ["perfume", "fragrancia", "colonia", "deo", "parfum", "eau"],
  ["batom", "labial", "labios", "gloss"],
  ["sabonete", "sabao", "barra", "liquido"],
  ["shampoo", "cabelo", "capilar"],
  ["condicionador", "cabelo", "capilar"],
  ["desodorante", "antitranspirante", "aerosol", "roll"],
  ["corporal", "corpo", "body"],
  ["facial", "rosto", "face"],
  ["mascara", "cilios"],
];

const mapaSinonimos = (() => {
  const m = new Map<string, Set<string>>();
  for (const grupo of SINONIMOS)
    for (const t of grupo) {
      const s = m.get(t) ?? new Set<string>();
      for (const o of grupo) if (o !== t) s.add(o);
      m.set(t, s);
    }
  return m;
})();

/** singular simples do português (apenas para a pesquisa). */
const semPlural = (t: string) =>
  t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;

/** palavras sem valor de busca */
const VAZIAS = new Set(["de","da","do","das","dos","para","com","sem","em","no","na","nos","nas","e","o","a","os","as","por","ao","um","uma"]);

const expandir = (token: string): string[] => {
  const base = semPlural(token);
  const out = new Set<string>([token, base]);
  const abrev = ABREVIACOES[base];
  if (abrev) out.add(abrev);
  return [...out];
};

/** distância de edição limitada (para tolerar erros de digitação). */
function distancia(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let melhor = i;
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(atual[j - 1]! + 1, anterior[j]! + 1, anterior[j - 1]! + custo);
      atual[j] = v;
      if (v < melhor) melhor = v;
    }
    if (melhor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length]!;
}

export type ItemIndexado = {
  codigo: string;
  /** texto original, exibido sem qualquer alteração */
  descricao: string;
  /** endereços e demais textos pesquisáveis */
  extra?: string;
};

type Entrada = { codigo: string; tokens: string[]; texto: string; desc: string };
export type IndiceBusca = { entradas: Entrada[]; porCodigo: Map<string, Entrada> };

/** Constrói o índice uma única vez por base carregada (rápido, local). */
export function criarIndice(itens: ItemIndexado[]): IndiceBusca {
  const entradas: Entrada[] = [];
  const porCodigo = new Map<string, Entrada>();
  for (const it of itens) {
    const desc = normalizarTexto(it.descricao);
    const texto = normalizarTexto(`${it.descricao} ${it.extra ?? ""}`);
    const tokens = texto ? [...new Set(texto.split(" ").filter(Boolean))] : [];
    const e: Entrada = { codigo: it.codigo, tokens, texto, desc };
    entradas.push(e);
    porCodigo.set(it.codigo, e);
  }
  return { entradas, porCodigo };
}


/** Pontuação de um token da pesquisa contra um token do produto. */
function pontuarToken(consulta: string, alvo: string): number {
  if (consulta === alvo) return 1;
  // abreviação nos dois sentidos: BAT ↔ BATOM (aprendida da própria base)
  if (alvo.startsWith(consulta) && consulta.length >= 3) return 0.9;
  if (consulta.startsWith(alvo) && alvo.length >= 3) return 0.8;
  if (consulta.length >= 4 && alvo.includes(consulta)) return 0.6;
  if (consulta.length >= 4) {
    const limite = consulta.length >= 7 ? 2 : 1;
    if (distancia(consulta, alvo, limite) <= limite) return 0.5;
  }
  return 0;
}

type Consulta = { formas: string[]; sinonimos: string[] };

function preparar(termo: string): Consulta[] {
  const t = normalizarTexto(termo);
  if (!t) return [];
  const brutos = t.split(" ").filter((x) => x && !VAZIAS.has(x));
  return (brutos.length ? brutos : t.split(" ").filter(Boolean))
    .map((token) => {
      const formas = expandir(token);
      const sin = new Set<string>();
      for (const f of formas) for (const s of mapaSinonimos.get(f) ?? []) sin.add(s);
      return { formas, sinonimos: [...sin] };
    });
}

export type Acerto = { codigo: string; score: number };

/**
 * Busca híbrida: exata → prefixo/abreviação → parcial → fuzzy → sinônimo,
 * com ranking por relevância. Toda a execução é local e instantânea.
 */
export function buscar(indice: IndiceBusca, termo: string, limite = 300): Acerto[] {
  const consultas = preparar(termo);
  if (!consultas.length) return [];
  const cru = termo.trim();
  const skuExato = /^\d{1,6}$/.test(cru) ? cru.padStart(5, "0").slice(-5) : "";
  const codigoCru = cru.replace(/\D/g, "");
  const frase = normalizarTexto(cru);

  const saida: Acerto[] = [];
  for (const e of indice.entradas) {
    let total = 0;
    let ok = true;
    for (const c of consultas) {
      let melhor = 0;
      // SKU sempre conta como termo exato
      for (const f of c.formas) {
        if (e.codigo === f || e.codigo.includes(f)) melhor = Math.max(melhor, e.codigo === f ? 1.2 : 0.7);
        if (melhor >= 1.2) break;
      }
      if (melhor < 1.2)
        for (const alvo of e.tokens) {
          for (const f of c.formas) {
            const p = pontuarToken(f, alvo);
            if (p > melhor) melhor = p;
          }
          if (melhor >= 1) break;
        }
      if (melhor === 0 && c.sinonimos.length)
        for (const alvo of e.tokens) {
          for (const s of c.sinonimos)
            if (alvo === s || alvo.startsWith(s) || (alvo.length >= 3 && s.startsWith(alvo))) {
              melhor = Math.max(melhor, 0.3);
              break;
            }
          if (melhor) break;
        }
      if (melhor === 0) {
        ok = false;
        break;
      }
      total += melhor;
    }
    if (!ok) continue;
    let score = total / consultas.length;
    // 1) SKU exato  2) código exato  3) descrição exata
    if (skuExato && e.codigo === skuExato) score += 10;
    else if (codigoCru && e.codigo === codigoCru) score += 8;
    if (frase && e.desc === frase) score += 5;
    else if (frase && e.desc.startsWith(frase)) score += 2;
    // 6) palavras na mesma ordem valem mais que fora de ordem
    else if (frase.includes(" ") && e.texto.includes(frase)) score += 1;
    saida.push({ codigo: e.codigo, score });
  }

  saida.sort((a, b) => b.score - a.score || a.codigo.localeCompare(b.codigo));
  return saida.slice(0, limite);
}
