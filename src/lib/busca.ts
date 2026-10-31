/**
 * Pesquisa inteligente de produtos.
 *
 * Esta camada é usada somente na Pesquisa. A bipagem/endereço continua
 * determinística: aproximações nunca escolhem ou alteram um SKU.
 * A descrição original da planilha é preservada; a normalização existe
 * exclusivamente no índice de busca.
 */

/** Minúsculas, sem acento, pontuação ou espaços duplicados. */
export const normalizarTexto = (s: string): string =>
  (s ?? "")
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

const ABREVIACOES: Record<string, string[]> = {
  bat: ["batom"], liq: ["liquido"], mat: ["matte"], hid: ["hidratante"],
  hidr: ["hidratante"], hidrat: ["hidratante"], corp: ["corporal"],
  sab: ["sabonete"], sabon: ["sabonete"], sh: ["shampoo"], shampo: ["shampoo"],
  cond: ["condicionador"], des: ["desodorante"], deso: ["desodorante"],
  perf: ["perfume"], col: ["colonia"], fem: ["feminino"], masc: ["masculino"],
  ref: ["refil"], cr: ["creme"], crm: ["creme"], loc: ["locao"],
  esm: ["esmalte"], antitransp: ["antitranspirante"], inf: ["infantil"],
  emb: ["embalagem"], frag: ["fragrancia"], hidrat: ["hidratante"],
  prot: ["protetor"], solar: ["sol"], un: ["unidade"], pct: ["pacote"],
  cx: ["caixa"], ml: ["mililitro"], gr: ["grama"], cap: ["capilar"],
};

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
  ["protetor", "protecao", "solar"],
  ["infantil", "crianca", "kids", "baby"],
];

const mapaSinonimos = (() => {
  const m = new Map<string, Set<string>>();
  for (const grupo of SINONIMOS)
    for (const palavra of grupo) {
      const atual = m.get(palavra) ?? new Set<string>();
      for (const outra of grupo) if (outra !== palavra) atual.add(outra);
      m.set(palavra, atual);
    }
  return m;
})();

const VAZIAS = new Set([
  "de","da","do","das","dos","para","com","sem","em","no","na","nos","nas",
  "e","o","a","os","as","por","ao","um","uma","un","x",
]);

const semPlural = (token: string) =>
  token.length > 3 && token.endsWith("s") && !token.endsWith("ss")
    ? token.slice(0, -1)
    : token;

function formasToken(token: string): string[] {
  const base = semPlural(token);
  const formas = new Set([token, base]);
  for (const [abreviacao, expandidas] of Object.entries(ABREVIACOES)) {
    if (base === abreviacao || base.startsWith(abreviacao) && abreviacao.length >= 3)
      for (const expandida of expandidas) formas.add(expandida);
    // Consulta completa também encontra a forma abreviada armazenada na planilha.
    if (expandidaComecaCom(base, expandidas)) formas.add(abreviacao);
  }
  return [...formas];
}

function expandidaComecaCom(token: string, expandidas: string[]) {
  return expandidas.some((palavra) => palavra.startsWith(token) && token.length >= 3);
}

/** Distância de Levenshtein limitada, com parada antecipada. */
function distancia(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let menor = atual[0]!;
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(
        atual[j - 1]! + 1,
        anterior[j]! + 1,
        anterior[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      menor = Math.min(menor, atual[j]!);
    }
    if (menor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length]!;
}

export type ItemIndexado = { codigo: string; descricao: string; extra?: string };
type Entrada = { codigo: string; tokens: string[]; texto: string; desc: string };
export type IndiceBusca = { entradas: Entrada[]; porCodigo: Map<string, Entrada> };

/** Constrói o índice uma única vez por base carregada. */
export function criarIndice(itens: ItemIndexado[]): IndiceBusca {
  const entradas: Entrada[] = [];
  const porCodigo = new Map<string, Entrada>();
  for (const item of itens) {
    const desc = normalizarTexto(item.descricao);
    const texto = normalizarTexto(`${item.descricao} ${item.extra ?? ""}`);
    const tokens = texto ? [...new Set(texto.split(" ").filter(Boolean))] : [];
    const entrada: Entrada = { codigo: item.codigo, tokens, texto, desc };
    entradas.push(entrada);
    porCodigo.set(item.codigo, entrada);
  }
  return { entradas, porCodigo };
}

/** Compara uma palavra digitada com uma palavra da descrição/endereços. */
function pontuarToken(consulta: string, alvo: string): number {
  if (consulta === alvo) return 1;
  // Abreviação e palavra completa nos dois sentidos: HIDR ↔ HIDRATANTE.
  if (consulta.length >= 2 && alvo.startsWith(consulta)) {
    if (consulta.length >= 4) return 0.91;
    if (consulta.length === 3) return 0.84;
    return 0.76;
  }
  if (alvo.length >= 2 && consulta.startsWith(alvo)) {
    if (alvo.length >= 4) return 0.88;
    if (alvo.length === 3) return 0.8;
    return 0.7;
  }
  // Trechos internos ajudam com descrições truncadas, sem aceitar palavras curtas.
  if (consulta.length >= 4 && alvo.includes(consulta)) return 0.68;
  if (alvo.length >= 5 && consulta.length >= 4 && consulta.includes(alvo)) return 0.62;
  // Pequenos erros de digitação: limite proporcional ao tamanho da palavra.
  if (consulta.length >= 5 && alvo.length >= 5) {
    const limite = consulta.length >= 9 ? 2 : 1;
    if (distancia(consulta, alvo, limite) <= limite) return 0.56;
  }
  return 0;
}

type Consulta = { original: string; formas: string[]; sinonimos: string[] };

function preparar(termo: string): Consulta[] {
  const texto = normalizarTexto(termo);
  if (!texto) return [];
  const tokens = texto.split(" ").filter((token) => token && !VAZIAS.has(token));
  return (tokens.length ? tokens : texto.split(" ").filter(Boolean)).map((original) => {
    const formas = formasToken(original);
    const sinonimos = new Set<string>();
    for (const forma of formas)
      for (const sinonimo of mapaSinonimos.get(forma) ?? []) sinonimos.add(sinonimo);
    return { original, formas, sinonimos: [...sinonimos] };
  });
}

export type Acerto = { codigo: string; score: number };

/**
 * Busca por todos os termos relevantes, com tolerância a abreviações,
 * palavras truncadas, plural, ordem diferente e erros simples de digitação.
 * Resultados aproximados são ordenados por relevância, nunca selecionados.
 */
export function buscar(indice: IndiceBusca, termo: string, limite = 300): Acerto[] {
  const consultas = preparar(termo);
  if (!consultas.length) return [];
  const cru = termo.trim();
  const skuExato = /^\d{1,6}$/.test(cru) ? cru.padStart(5, "0").slice(-5) : "";
  const codigoCru = cru.replace(/\D/g, "");
  const frase = normalizarTexto(cru);
  const saida: Acerto[] = [];

  for (const entrada of indice.entradas) {
    let total = 0;
    let sinonimosUsados = 0;
    let valido = true;
    for (const consulta of consultas) {
      let melhor = 0;
      // Código/SKU é sempre tratado separadamente da descrição.
      for (const forma of consulta.formas) {
        if (entrada.codigo === forma || entrada.codigo.includes(forma))
          melhor = Math.max(melhor, entrada.codigo === forma ? 1.2 : 0.7);
      }
      if (melhor < 1.2) {
        for (const alvo of entrada.tokens) {
          for (const forma of consulta.formas)
            melhor = Math.max(melhor, pontuarToken(forma, alvo));
        }
      }
      // Sinônimos têm peso menor e só entram como último recurso.
      if (melhor === 0 && consulta.sinonimos.length) {
        for (const alvo of entrada.tokens) {
          if (consulta.sinonimos.some((sin) =>
            alvo === sin || (sin.length >= 4 && (alvo.startsWith(sin) || sin.startsWith(alvo))),
          )) {
            melhor = 0.34;
            sinonimosUsados++;
            break;
          }
        }
      }
      if (melhor === 0) {
        valido = false;
        break;
      }
      total += melhor;
    }
    if (!valido) continue;

    let score = total / consultas.length;
    // Correspondências na descrição original têm prioridade sobre endereços.
    if (frase && entrada.desc === frase) score += 6;
    else if (frase && entrada.desc.startsWith(frase)) score += 3;
    else if (frase && entrada.desc.includes(frase)) score += 2;
    if (frase.includes(" ") && entrada.desc.includes(frase)) score += 1.5;
    // Evita que resultados sustentados quase só por sinônimos dominem a lista.
    score -= sinonimosUsados * 0.08;
    if (skuExato && entrada.codigo === skuExato) score += 20;
    else if (codigoCru && entrada.codigo === codigoCru) score += 12;
    saida.push({ codigo: entrada.codigo, score });
  }

  saida.sort((a, b) => b.score - a.score || a.codigo.localeCompare(b.codigo));
  return saida.slice(0, limite);
}
