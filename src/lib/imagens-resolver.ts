/**
 * ProductImageResolver — localiza a imagem OFICIAL de um produto a partir do
 * SKU de 5 dígitos e da marca.
 *
 * Fluxo: SKU → marca → regra da marca → código comercial (ex.: B85124) →
 * consulta ao catálogo público da loja oficial → confirmação do produto
 * (fuzzy, tolerante às abreviações da Base Geral) → imagem principal.
 *
 * Este módulo é ISOMÓRFICO: roda no servidor (lote/diagnóstico) e no
 * navegador do usuário (sob demanda). Nunca lança: qualquer falha vira um
 * resultado com status `erro`/`nao_encontrada` e o ROCCO segue funcionando.
 */

export type RegraMarca = {
  marca: string;
  prefixo: string;
  formatoBusca: string;
  dominios: string[];
  pistas: string[];
  prioridade: number;
  ativa: boolean;
};

/** Usado apenas se o banco estiver indisponível (offline / primeiro acesso). */
export const REGRAS_PADRAO: RegraMarca[] = [
  {
    marca: "O Boticário",
    prefixo: "B",
    formatoBusca: "B{SKU}",
    dominios: ["https://www.boticario.com.br"],
    pistas: ["boticario", "cuide-se bem", "cuide se bem", "malbec", "egeo", "nativa spa", "match", "floratta", "lily", "arbo"],
    prioridade: 10,
    ativa: true,
  },
  {
    marca: "Eudora",
    prefixo: "E",
    formatoBusca: "E{SKU}",
    dominios: ["https://www.eudora.com.br"],
    pistas: ["eudora", "siage", "strong intention"],
    prioridade: 20,
    ativa: true,
  },
  {
    marca: "Quem Disse, Berenice?",
    prefixo: "Q",
    formatoBusca: "Q{SKU}",
    dominios: ["https://www.quemdisseberenice.com.br"],
    pistas: ["quem disse", "berenice", "qdb", "desobediente"],
    prioridade: 30,
    ativa: true,
  },
  {
    marca: "O.U.i",
    prefixo: "",
    formatoBusca: "{SKU}",
    dominios: ["https://oui.com.br", "https://www.ouiparis.com"],
    pistas: ["o.u.i", "oui", "ouiparis", "elegance royale"],
    prioridade: 40,
    ativa: true,
  },
];

export type StatusImagem = "pendente" | "buscando" | "encontrada" | "nao_encontrada" | "erro";
export type Confianca = "alta" | "media" | "baixa";

export type ResultadoResolucao = {
  sku: string;
  marca: string;
  codigoMarca: string;
  nome: string;
  urlImagem: string;
  urlThumb: string;
  urlPagina: string;
  fonte: string;
  status: StatusImagem;
  confianca: Confianca;
  erro: string;
  duracaoMs: number;
};

const norm = (s: string) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Abreviações comuns da Base Geral → termo completo usado nas lojas. */
const ABREVIACOES: Record<string, string> = {
  loc: "locao",
  locao: "locao",
  desod: "desodorante",
  des: "desodorante",
  hidrat: "hidratante",
  hid: "hidratante",
  cbem: "cuide se bem",
  cse: "cuide se bem",
  corp: "corporal",
  col: "colonia",
  colon: "colonia",
  perf: "perfume",
  edp: "eau de parfum",
  edt: "eau de toilette",
  sab: "sabonete",
  shamp: "shampoo",
  cond: "condicionador",
  cr: "creme",
  crm: "creme",
  bat: "batom",
  masc: "mascara",
  fem: "feminino",
  masc_: "masculino",
  inf: "infantil",
  ref: "refil",
  kit: "kit",
};

/** Palavras da descrição já expandidas e sem ruído (tamanhos, unidades). */
export function palavrasProduto(texto: string): string[] {
  const bruto = norm(texto).split(" ").filter(Boolean);
  const saida: string[] = [];
  for (const p of bruto) {
    if (/^\d+$/.test(p)) continue; // números soltos (SKU, gramatura)
    if (/^\d+(ml|g|kg|l|un)$/.test(p)) continue;
    const expandido = ABREVIACOES[p] ?? p;
    for (const parte of expandido.split(" ")) if (parte.length >= 3) saida.push(parte);
  }
  return [...new Set(saida)];
}

/** Aplica a regra configurável da marca: B{SKU}, E{SKU}, Q{SKU} ou {SKU}. */
export function gerarCodigoMarca(sku: string, regra: RegraMarca | null): string {
  if (!regra) return sku;
  const formato = regra.formatoBusca || "{SKU}";
  return formato.replace(/\{SKU\}/gi, sku).replace(/\{PREFIXO\}/gi, regra.prefixo ?? "");
}

/** Ordena as marcas começando pela mais provável (pistas na marca/descrição). */
export function ordenarRegras(regras: RegraMarca[], texto: string): RegraMarca[] {
  const t = ` ${norm(texto)} `;
  return regras
    .filter((r) => r.ativa)
    .map((r) => ({
      r,
      peso: r.pistas.some((p) => t.includes(` ${norm(p)} `) || t.includes(norm(p))) ? 0 : 1,
    }))
    .sort((a, b) => a.peso - b.peso || a.r.prioridade - b.r.prioridade)
    .map((x) => x.r);
}

type Candidato = {
  nome: string;
  referencias: string[];
  imagens: string[];
  pagina: string;
};

/** Converte a resposta do catálogo público (VTEX) em candidatos simples. */
function candidatosVtex(lista: unknown, base: string): Candidato[] {
  if (!Array.isArray(lista)) return [];
  return (lista as Record<string, unknown>[]).map((bruto) => {
    const itens = (bruto["items"] ?? []) as Record<string, unknown>[];
    return {
      nome: String(bruto["productName"] ?? ""),
      referencias: [
        String(bruto["productReference"] ?? ""),
        String(bruto["productId"] ?? ""),
        ...itens.map((i) => String(i["itemId"] ?? "")),
        ...itens.flatMap((i) =>
          ((i["referenceId"] ?? []) as { Value?: string }[]).map((r) => String(r?.Value ?? "")),
        ),
        ...itens.flatMap((i) => (i["ean"] ? [String(i["ean"])] : [])),
      ].filter(Boolean),
      imagens: itens
        .flatMap((i) => (i["images"] ?? []) as { imageUrl?: string }[])
        .map((im) => String(im?.imageUrl ?? ""))
        .filter((u) => u.startsWith("http")),
      pagina: String(bruto["link"] ?? base),
    };
  });
}

/**
 * Confirma se o candidato é realmente o produto da Base Geral.
 * Nunca aceita só porque o número apareceu em algum lugar da página.
 */
export function validar(
  candidato: Candidato,
  sku: string,
  codigoMarca: string,
  descricao: string,
): Confianca | null {
  const refs = candidato.referencias.map((r) => r.toUpperCase());
  const porCodigo =
    refs.some((r) => r === codigoMarca.toUpperCase()) ||
    refs.some((r) => r.replace(/\D/g, "") === sku);
  const palavras = palavrasProduto(descricao);
  const nome = ` ${norm(candidato.nome)} `;
  const batidas = palavras.filter((p) => nome.includes(p)).length;
  const proporcao = palavras.length ? batidas / palavras.length : 0;

  if (porCodigo && (batidas >= 1 || !palavras.length)) return "alta";
  if (porCodigo) return "media";
  if (batidas >= 3 && proporcao >= 0.5) return "media";
  return null;
}

/** Miniatura otimizada do próprio CDN da loja (VTEX aceita ...-WxH). */
export function miniatura(url: string): string {
  const m = url.match(/^(https?:\/\/.+\/ids\/\d+)(-\d+-\d+)?(.*)$/);
  return m ? `${m[1]}-300-300${m[3] ?? ""}` : url;
}

export type Buscador = (url: string) => Promise<unknown>;

/** Consulta padrão ao catálogo público, com timeout curto. */
export const buscadorPadrao: Buscador = async (url) => {
  const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return await r.json();
};

const vazio = (sku: string): ResultadoResolucao => ({
  sku,
  marca: "",
  codigoMarca: "",
  nome: "",
  urlImagem: "",
  urlThumb: "",
  urlPagina: "",
  fonte: "",
  status: "nao_encontrada",
  confianca: "baixa",
  erro: "",
  duracaoMs: 0,
});

export type Alvo = { sku: string; descricao: string; marca?: string };

/**
 * Resolve a imagem de UM produto. Tenta o código comercial da marca e, se
 * necessário, o SKU puro, sempre em fontes oficiais.
 */
export async function resolverImagem(
  alvo: Alvo,
  regras: RegraMarca[],
  buscar: Buscador = buscadorPadrao,
): Promise<ResultadoResolucao> {
  const inicio = Date.now();
  const sku = String(alvo.sku ?? "").replace(/\D/g, "").padStart(5, "0");
  const saida = vazio(sku);
  if (!/^\d{5}$/.test(sku)) {
    return { ...saida, status: "erro", erro: "SKU inválido (esperado 5 dígitos)", duracaoMs: 0 };
  }

  const candidatasMarcas = ordenarRegras(regras.length ? regras : REGRAS_PADRAO, `${alvo.marca ?? ""} ${alvo.descricao}`);
  let ultimoErro = "";

  for (const regra of candidatasMarcas) {
    const codigo = gerarCodigoMarca(sku, regra);
    const termos = [...new Set([codigo, sku])];
    for (const base of regra.dominios) {
      for (const termo of termos) {
        let lista: unknown;
        try {
          lista = await buscar(
            `${base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(termo)}&_from=0&_to=9`,
          );
        } catch (e) {
          ultimoErro = e instanceof Error ? e.message : "falha na consulta";
          continue;
        }
        for (const c of candidatosVtex(lista, base)) {
          const confianca = validar(c, sku, codigo, alvo.descricao ?? "");
          if (!confianca || !c.imagens.length) continue;
          const url = c.imagens[0]!;
          return {
            sku,
            marca: regra.marca,
            codigoMarca: codigo,
            nome: c.nome,
            urlImagem: url,
            urlThumb: miniatura(url),
            urlPagina: c.pagina,
            fonte: regra.marca,
            status: "encontrada",
            confianca,
            erro: "",
            duracaoMs: Date.now() - inicio,
          };
        }
      }
    }
  }

  return {
    ...saida,
    marca: alvo.marca ?? "",
    codigoMarca: gerarCodigoMarca(sku, candidatasMarcas[0] ?? null),
    status: ultimoErro ? "erro" : "nao_encontrada",
    erro: ultimoErro,
    duracaoMs: Date.now() - inicio,
  };
}
