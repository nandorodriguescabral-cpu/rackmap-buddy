/**
 * Descoberta da imagem do produto NO NAVEGADOR do usuário.
 *
 * Por que aqui e não no servidor: as lojas oficiais bloqueiam requisições
 * vindas de servidores/datacenters (Access Denied da CDN). No aparelho do
 * usuário a consulta é uma navegação comum ao catálogo PÚBLICO — sem login,
 * sem CAPTCHA, sem área privada. Se a fonte recusar (bloqueio, CORS ou
 * indisponibilidade), a imagem simplesmente não é associada e o ROCCO segue
 * funcionando: nada é interrompido e nenhum dado é perdido.
 */
import { registrarImagens } from "./imagens.functions";

export type FonteImagem = { chave: string; nome: string; base: string; pistas: string[] };

/** Lojas oficiais suportadas. Ampliável: basta acrescentar uma entrada. */
export const FONTES: FonteImagem[] = [
  {
    chave: "boticario",
    nome: "O Boticário",
    base: "https://www.boticario.com.br",
    pistas: ["boticario", "cuide-se bem", "cuide se bem", "malbec", "egeo", "nativa spa", "match", "floratta"],
  },
  {
    chave: "qdb",
    nome: "Quem Disse, Berenice?",
    base: "https://www.quemdisseberenice.com.br",
    pistas: ["quem disse", "berenice", "qdb"],
  },
  { chave: "oui", nome: "O.U.i", base: "https://www.ouiparis.com", pistas: ["o.u.i", "oui", "ouiparis"] },
  { chave: "eudora", nome: "Eudora", base: "https://www.eudora.com.br", pistas: ["eudora", "siage"] },
];

const norm = (s: string) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type Achado = {
  sku: string;
  marca: string;
  nome: string;
  urlPagina: string;
  urlImagem: string;
  fonte: string;
};

/** Consulta o catálogo público (VTEX) de uma loja e valida SKU + produto. */
async function consultar(f: FonteImagem, sku: string, descricao: string): Promise<Achado | null> {
  const url = `${f.base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(sku)}&_from=0&_to=9`;
  let lista: unknown;
  try {
    const r = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return null;
    lista = await r.json();
  } catch {
    return null; // bloqueio, CORS ou fonte fora do ar: falha em silêncio
  }
  if (!Array.isArray(lista) || !lista.length) return null;

  const palavras = norm(descricao)
    .split(" ")
    .filter((p) => p.length >= 4);

  for (const bruto of lista as Record<string, unknown>[]) {
    const itens = (bruto["items"] ?? []) as Record<string, unknown>[];
    const nome = String(bruto["productName"] ?? "");
    const referencias = [
      String(bruto["productReference"] ?? ""),
      ...itens.map((i) => String(i["itemId"] ?? "")),
      ...itens.flatMap((i) =>
        ((i["referenceId"] ?? []) as { Value?: string }[]).map((r) => String(r?.Value ?? "")),
      ),
      ...itens.flatMap((i) => ((i["ean"] ? [String(i["ean"])] : []) as string[])),
    ];
    // validação: o SKU precisa aparecer nas referências OU o nome precisa bater
    // com pelo menos duas palavras da descrição da Base Geral.
    const porSku = referencias.some((r) => r.replace(/\D/g, "").includes(sku));
    const batidas = palavras.filter((p) => norm(nome).includes(p)).length;
    if (!porSku && batidas < 2) continue;

    const imagem = itens
      .flatMap((i) => (i["images"] ?? []) as { imageUrl?: string }[])
      .map((im) => String(im?.imageUrl ?? ""))
      .find((u) => u.startsWith("http"));
    if (!imagem) continue;

    return {
      sku,
      marca: f.nome,
      nome,
      urlPagina: String(bruto["link"] ?? `${f.base}/${sku}/p`),
      urlImagem: imagem,
      fonte: f.nome,
    };
  }
  return null;
}

/** Ordena as fontes começando pela marca mais provável do produto. */
const ordenarFontes = (texto: string) => {
  const t = norm(texto);
  return [...FONTES].sort(
    (a, b) =>
      (a.pistas.some((p) => t.includes(norm(p))) ? 0 : 1) -
      (b.pistas.some((p) => t.includes(norm(p))) ? 0 : 1),
  );
};

export type Alvo = { sku: string; descricao: string; marca?: string };

/**
 * Procura as imagens no navegador e grava o resultado no cache central.
 * Retorna quantas foram encontradas. Nunca lança.
 */
export async function descobrirNoNavegador(alvos: Alvo[]): Promise<number> {
  const validos = alvos.filter((a) => /^\d{5}$/.test(a.sku)).slice(0, 8);
  if (!validos.length) return 0;

  const resultados: (Achado & { encontrada: boolean })[] = [];
  for (const alvo of validos) {
    let achado: Achado | null = null;
    for (const f of ordenarFontes(`${alvo.marca ?? ""} ${alvo.descricao}`)) {
      achado = await consultar(f, alvo.sku, alvo.descricao);
      if (achado) break;
    }
    resultados.push(
      achado
        ? { ...achado, encontrada: true }
        : {
            sku: alvo.sku,
            marca: alvo.marca ?? "",
            nome: "",
            urlPagina: "",
            urlImagem: "",
            fonte: "",
            encontrada: false,
          },
    );
  }

  try {
    await registrarImagens({ data: { itens: resultados } });
  } catch {
    // sem permissão ou offline: o cache central fica como está
  }
  return resultados.filter((r) => r.encontrada).length;
}
