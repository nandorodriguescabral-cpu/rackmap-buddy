/**
 * Descoberta da imagem oficial do produto.
 *
 * Usa apenas o catálogo PÚBLICO das lojas oficiais das marcas (nenhum login,
 * nenhuma área privada, nenhum CAPTCHA, nenhum scraping amplo). Se a fonte
 * estiver indisponível ou a correspondência não for confiável, a imagem
 * simplesmente não é associada — o ROCCO continua funcionando normalmente.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Lojas oficiais suportadas. Ampliável: basta acrescentar uma entrada. */
export const FONTES_IMAGEM: { chave: string; nome: string; base: string; pistas: string[] }[] = [
  {
    chave: "boticario",
    nome: "O Boticário",
    base: "https://www.boticario.com.br",
    pistas: ["boticario", "cuide-se bem", "cuide se bem", "malbec", "egeo", "nativa spa", "match"],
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

type Achado = { url: string; pagina: string; nome: string; fonte: string };

/** Consulta o catálogo público (VTEX) de uma loja e valida SKU + produto. */
async function consultar(
  base: string,
  fonte: string,
  sku: string,
  descricao: string,
): Promise<Achado | null> {
  const url = `${base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(sku)}&_from=0&_to=9`;
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "ROCCO/1.0 (consulta de catalogo publico)" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return null;
  }
  if (!resposta.ok) return null;
  let lista: unknown;
  try {
    lista = await resposta.json();
  } catch {
    return null;
  }
  if (!Array.isArray(lista) || !lista.length) return null;

  const palavras = norm(descricao).split(" ").filter((p) => p.length >= 4);
  for (const bruto of lista as Record<string, unknown>[]) {
    const itens = (bruto["items"] ?? []) as Record<string, unknown>[];
    const nome = String(bruto["productName"] ?? "");
    const referencias = [
      String(bruto["productReference"] ?? ""),
      ...itens.flatMap((i) => [String(i["itemId"] ?? ""), String(i["referenceId"] ? "" : "")]),
      ...itens.flatMap((i) =>
        ((i["referenceId"] ?? []) as { Value?: string }[]).map((r) => String(r?.Value ?? "")),
      ),
      ...itens.flatMap((i) => ((i["ean"] ? [String(i["ean"])] : []) as string[])),
    ];
    // validação: o SKU precisa aparecer nas referências OU o nome precisa
    // bater com pelo menos duas palavras da descrição da Base Geral.
    const porSku = referencias.some((r) => r.replace(/\D/g, "").includes(sku));
    const batidas = palavras.filter((p) => norm(nome).includes(p)).length;
    if (!porSku && batidas < 2) continue;

    const imagem = itens
      .flatMap((i) => (i["images"] ?? []) as { imageUrl?: string }[])
      .map((im) => String(im?.imageUrl ?? ""))
      .find((u) => u.startsWith("http"));
    if (!imagem) continue;
    return {
      url: imagem,
      pagina: String(bruto["link"] ?? `${base}/?q=${sku}`),
      nome,
      fonte,
    };
  }
  return null;
}

type Entrada = { itens: { sku: string; descricao: string; marca?: string }[] };

/**
 * Busca imagens para até 12 SKUs e grava o resultado no cache
 * (`produto_imagens`). Imagens marcadas como manuais nunca são sobrescritas.
 */
export const descobrirImagens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: Entrada) => ({
    itens: (input.itens ?? []).slice(0, 12).map((i) => ({
      sku: String(i.sku ?? "").replace(/\D/g, "").slice(0, 5),
      descricao: String(i.descricao ?? "").slice(0, 200),
      marca: String(i.marca ?? "").slice(0, 60),
    })),
  }))
  .handler(async ({ data, context }) => {
    const alvos = data.itens.filter((i) => /^\d{5}$/.test(i.sku));
    if (!alvos.length) return { encontradas: 0 };

    const { data: cache } = await context.supabase
      .from("produto_imagens")
      .select("sku, origem, status")
      .in(
        "sku",
        alvos.map((a) => a.sku),
      );
    const manual = new Set((cache ?? []).filter((c) => c.origem === "manual").map((c) => c.sku));

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let encontradas = 0;

    for (const alvo of alvos) {
      if (manual.has(alvo.sku)) continue;
      const texto = norm(`${alvo.marca} ${alvo.descricao}`);
      const ordenadas = [...FONTES_IMAGEM].sort((a, b) => {
        const pa = a.pistas.some((p) => texto.includes(norm(p))) ? 0 : 1;
        const pb = b.pistas.some((p) => texto.includes(norm(p))) ? 0 : 1;
        return pa - pb;
      });

      let achado: Achado | null = null;
      for (const f of ordenadas) {
        achado = await consultar(f.base, f.nome, alvo.sku, alvo.descricao);
        if (achado) break;
      }

      const agora = new Date().toISOString();
      await supabaseAdmin.from("produto_imagens").upsert(
        {
          sku: alvo.sku,
          marca: achado?.fonte ?? alvo.marca,
          nome: achado?.nome ?? "",
          url_pagina: achado?.pagina ?? "",
          url_imagem: achado?.url ?? "",
          fonte: achado?.fonte ?? "",
          origem: "auto",
          status: achado ? "encontrada" : "nao_encontrada",
          descoberto_em: achado ? agora : null,
          verificado_em: agora,
        } as never,
        { onConflict: "sku" },
      );
      if (achado) encontradas++;
    }
    return { encontradas };
  });

type Registro = {
  itens: {
    sku: string;
    marca: string;
    nome: string;
    urlPagina: string;
    urlImagem: string;
    fonte: string;
    encontrada: boolean;
  }[];
};

/**
 * Grava no cache central as imagens descobertas pelo NAVEGADOR do usuário.
 * Imagens definidas manualmente pelo administrador nunca são sobrescritas.
 */
export const registrarImagens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: Registro) => ({
    itens: (input.itens ?? []).slice(0, 12).map((i) => ({
      sku: String(i.sku ?? "").replace(/\D/g, "").slice(0, 5),
      marca: String(i.marca ?? "").slice(0, 80),
      nome: String(i.nome ?? "").slice(0, 200),
      urlPagina: String(i.urlPagina ?? "").slice(0, 500),
      urlImagem: String(i.urlImagem ?? "").slice(0, 500),
      fonte: String(i.fonte ?? "").slice(0, 80),
      encontrada: Boolean(i.encontrada) && String(i.urlImagem ?? "").startsWith("http"),
    })),
  }))
  .handler(async ({ data, context }) => {
    const itens = data.itens.filter((i) => /^\d{5}$/.test(i.sku));
    if (!itens.length) return { gravadas: 0 };

    const { data: cache } = await context.supabase
      .from("produto_imagens")
      .select("sku, origem")
      .in("sku", itens.map((i) => i.sku));
    const manual = new Set((cache ?? []).filter((c) => c.origem === "manual").map((c) => c.sku));

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agora = new Date().toISOString();
    const linhas = itens
      .filter((i) => !manual.has(i.sku))
      .map((i) => ({
        sku: i.sku,
        marca: i.marca,
        nome: i.nome,
        url_pagina: i.urlPagina,
        url_imagem: i.encontrada ? i.urlImagem : "",
        fonte: i.fonte,
        origem: "auto",
        status: i.encontrada ? "encontrada" : "nao_encontrada",
        descoberto_em: i.encontrada ? agora : null,
        verificado_em: agora,
      }));
    if (!linhas.length) return { gravadas: 0 };
    const { error } = await supabaseAdmin
      .from("produto_imagens")
      .upsert(linhas as never, { onConflict: "sku" });
    if (error) throw new Error(error.message);
    return { gravadas: linhas.filter((l) => l.status === "encontrada").length };
  });

/* ------------------------------------------------------------------------ */
/* ProductImageResolver — versão com regras de marca configuráveis           */
/* ------------------------------------------------------------------------ */

import { resolverImagem, REGRAS_PADRAO, type RegraMarca, type ResultadoResolucao } from "./imagens-resolver";

type EntradaResolucao = { itens: { sku: string; descricao: string; marca?: string }[] };

const limparItens = (input: EntradaResolucao, max: number) => ({
  itens: (input.itens ?? []).slice(0, max).map((i) => ({
    sku: String(i.sku ?? "").replace(/\D/g, "").slice(0, 5),
    descricao: String(i.descricao ?? "").slice(0, 200),
    marca: String(i.marca ?? "").slice(0, 80),
  })),
});

/** Regras de marca lidas do banco (com queda para as regras padrão). */
async function regrasDoBanco(): Promise<RegraMarca[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("marca_regras")
    .select("marca, prefixo, formato_busca, dominios, pistas, prioridade, ativa")
    .order("prioridade");
  if (!data?.length) return REGRAS_PADRAO;
  return data.map((r) => ({
    marca: r.marca,
    prefixo: r.prefixo ?? "",
    formatoBusca: r.formato_busca || "{SKU}",
    dominios: r.dominios ?? [],
    pistas: r.pistas ?? [],
    prioridade: r.prioridade ?? 100,
    ativa: r.ativa,
  }));
}

/** Grava (sem sobrescrever imagens manuais) um lote de resultados. */
async function gravarResultados(resultados: ResultadoResolucao[]) {
  if (!resultados.length) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: cache } = await supabaseAdmin
    .from("produto_imagens")
    .select("sku, origem")
    .in("sku", resultados.map((r) => r.sku));
  const manual = new Set((cache ?? []).filter((c) => c.origem === "manual").map((c) => c.sku));
  const agora = new Date().toISOString();
  const linhas = resultados
    .filter((r) => !manual.has(r.sku))
    .map((r) => ({
      sku: r.sku,
      marca: r.marca,
      nome: r.nome,
      url_pagina: r.urlPagina,
      url_imagem: r.urlImagem,
      url_thumb: r.urlThumb,
      codigo_marca: r.codigoMarca,
      confianca: r.confianca,
      fonte: r.fonte,
      erro: r.erro,
      origem: "auto",
      status: r.status === "encontrada" ? "encontrada" : r.status === "erro" ? "erro" : "nao_encontrada",
      descoberto_em: r.status === "encontrada" ? agora : null,
      verificado_em: agora,
    }));
  if (!linhas.length) return 0;
  const { error } = await supabaseAdmin
    .from("produto_imagens")
    .upsert(linhas as never, { onConflict: "sku" });
  if (error) throw new Error(error.message);
  return linhas.filter((l) => l.status === "encontrada").length;
}

/**
 * Resolve as imagens NO SERVIDOR (usado no diagnóstico, no processamento em
 * lote e como alternativa quando o navegador não consegue consultar a fonte).
 */
export const resolverImagensServidor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: EntradaResolucao) => limparItens(input, 50))
  .handler(async ({ data }) => {
    const alvos = data.itens.filter((i) => /^\d{5}$/.test(i.sku));
    if (!alvos.length) return { resultados: [] as ResultadoResolucao[] };
    const regras = await regrasDoBanco();
    const resultados: ResultadoResolucao[] = [];
    for (const alvo of alvos) resultados.push(await resolverImagem(alvo, regras));
    await gravarResultados(resultados);
    return { resultados };
  });

/** Grava no cache central resultados resolvidos pelo NAVEGADOR do usuário. */
export const registrarResolucoes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { itens: ResultadoResolucao[] }) => ({
    itens: (input.itens ?? []).slice(0, 50),
  }))
  .handler(async ({ data }) => {
    const itens = data.itens.filter((r) => /^\d{5}$/.test(r.sku));
    const gravadas = await gravarResultados(itens);
    return { gravadas };
  });
