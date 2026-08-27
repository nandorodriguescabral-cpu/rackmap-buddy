/**
 * Porta-Palete — área independente do mapa das Ruas.
 *
 * Planilha própria: cada linha da planilha é uma posição e a célula de SKUs
 * aceita vários códigos separados por ";" (ex.: "12345;54321").
 * A quantidade de caixas pertence ao sistema (banco), NUNCA à planilha.
 * Quando a quantidade chega a zero o SKU sai da posição.
 */
import * as XLSX from "xlsx";
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { normalizarSku } from "./sku";
import { nomeArquivoExportado, patchWorkbook } from "./xlsx-io";
import { BUCKET } from "./cloud";
import { fonteAtiva, garantirFontes, registrarFonte } from "./fontes";

export const PP_BASE_ID = "porta_palete";
const K_PP = "end.portapalete";
const K_PP_FILE = "end.portapalete.original";
const K_PP_FILA = "end.portapalete.fila";


export type ItemPP = { sku: string; caixas: number };
/** Endereço padronizado: Rua → Porta-Palete → Rack → Linha → Coluna. */
export type EnderecoPP = {
  rua: string | null;
  estrutura: string | null;
  rack: string | null;
  linha: string | null;
  coluna: string | null;
};
export type PosicaoPP = {
  id: string;
  label: string;
  sheetRow: number | null;
  itens: ItemPP[];
} & EnderecoPP;

/** Rótulo sempre na ordem Rua → Porta-Palete → Rack → Linha → Coluna. */
export function rotuloEndereco(e: EnderecoPP, alternativo = ""): string {
  const partes = [
    e.rua ? `Rua ${e.rua}` : null,
    e.estrutura ? `Porta-Palete ${e.estrutura}` : null,
    e.rack ? `Rack ${e.rack}` : null,
    e.linha ? `Linha ${e.linha}` : null,
    e.coluna ? `Coluna ${e.coluna}` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" • ") : alternativo;
}

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

export const skusDaCelula = (v: string): string[] =>
  clean(v)
    .split(/[;,/]/)
    .map((s) => normalizarSku(s))
    .filter((s) => s.length === 5);

export const celulaDeSkus = (itens: ItemPP[]) => itens.map((i) => i.sku).join(";");

/** Pré-visualização da importação da planilha do Porta-Palete (nada é gravado). */
export type PreviaPP = {
  nomeArquivo: string;
  sheetName: string;
  colunaSkus: string;
  headerRow: number;
  posicoes: PosicaoPP[];
  novos: number;
  alterados: number;
  removidos: number;
  erros: string[];
};

const letra = (i0: number) => {
  let n = i0 + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export function analisarPortaPalete(
  buffer: ArrayBuffer,
  nomeArquivo: string,
  atuais: PosicaoPP[],
): PreviaPP {
  const wb = XLSX.read(buffer, { type: "array", cellText: true, raw: false });
  const sheetName = wb.SheetNames[0]!;
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(wb.Sheets[sheetName]!, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: true,
  });

  const alvo = ["sku", "skus", "codigo", "codigomaterial", "material", "produto"];
  let headerRow = -1;
  let iSku = -1;
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const h = (rows[r] ?? []).map((v) => norm(clean(v)));
    const i = h.findIndex((x) => alvo.includes(x)) >= 0 ? h.findIndex((x) => alvo.includes(x)) : h.findIndex((x) => alvo.some((a) => x.includes(a)));
    if (i >= 0) {
      headerRow = r;
      iSku = i;
      break;
    }
  }
  if (headerRow < 0) throw new Error("Não encontrei a coluna de SKU nesta planilha do Porta-Palete.");
  const header = (rows[headerRow] ?? []).map(clean);
  const headerNorm = header.map(norm);

  // colunas de endereço detectadas dinamicamente na própria planilha
  const acha = (chaves: string[], evitar: string[] = []) =>
    headerNorm.findIndex(
      (h, i) => i !== iSku && h && chaves.some((c) => h.includes(c)) && !evitar.some((c) => h.includes(c)),
    );
  const iRua = acha(["rua", "estacao", "corredor"]);
  const iEstrutura = acha(["portapalete", "portpalete", "pp", "estrutura"]);
  const iRack = acha(["rack", "predio", "modulo"]);
  const iLinha = acha(["linha", "nivel", "andar"]);
  const iColuna = acha(["coluna", "vaga", "posicao"], ["portapalete"]);

  const erros: string[] = [];
  const posicoes: PosicaoPP[] = [];
  const antes = new Map(atuais.map((p) => [p.id, p]));

  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const val = (i: number) => (i >= 0 ? clean(row[i]) || null : null);
    const endereco: EnderecoPP = {
      rua: val(iRua),
      estrutura: val(iEstrutura),
      rack: val(iRack),
      linha: val(iLinha),
      coluna: val(iColuna),
    };
    const alternativo =
      header
        .map((h, i) => (i === iSku || !h ? "" : clean(row[i])))
        .filter(Boolean)
        .slice(0, 3)
        .join(" • ") || `Linha ${r + 1}`;
    const rotulo = rotuloEndereco(endereco, alternativo);
    const skus = skusDaCelula(clean(row[iSku]));
    const id = `pp-${r + 1}`;
    if (!skus.length && !clean(row[iSku]) && !rotulo.trim()) continue;
    const anterior = antes.get(id);
    posicoes.push({
      id,
      label: rotulo,
      sheetRow: r + 1,
      ...endereco,
      itens: skus.map((sku) => ({
        sku,
        caixas: anterior?.itens.find((i) => i.sku === sku)?.caixas ?? 1,
      })),
    });
  }

  derivarLinhas(posicoes);
  const novosIds = new Set(posicoes.map((p) => p.id));

  return {
    nomeArquivo,
    sheetName,
    colunaSkus: letra(iSku),
    headerRow: headerRow + 1,
    posicoes,
    novos: posicoes.filter((p) => !antes.has(p.id)).length,
    alterados: posicoes.filter((p) => {
      const a = antes.get(p.id);
      return a && celulaDeSkus(a.itens) !== celulaDeSkus(p.itens);
    }).length,
    removidos: atuais.filter((p) => !novosIds.has(p.id)).length,
    erros,
  };
}

/** Grava a estrutura importada no banco central e no cache offline. */
export async function confirmarImportacaoPP(previa: PreviaPP, buffer: ArrayBuffer): Promise<void> {
  const caminho = `original/${PP_BASE_ID}.xlsx`;
  await supabase.storage.from(BUCKET).upload(caminho, buffer, {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    upsert: true,
  });
  await supabase.from("bases").upsert({
    id: PP_BASE_ID,
    nome_arquivo: previa.nomeArquivo,
    storage_path: caminho,
    sheet_name: previa.sheetName,
    codigo_col: previa.colunaSkus,
    header_row: previa.headerRow,
  });

  const lotes = <T,>(a: T[], n: number) => {
    const o: T[][] = [];
    for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n));
    return o;
  };

  for (const lote of lotes(previa.posicoes, 400)) {
    const { error } = await supabase
      .from("pp_posicoes")
      .upsert(
        lote.map((p) => ({
          id: p.id,
          label: p.label,
          sheet_row: p.sheetRow,
          rua: p.rua,
          estrutura: p.estrutura,
          rack: p.rack,
          linha: p.linha,
          coluna: p.coluna,
        })),
      );
    if (error) throw new Error(error.message);
  }

  const itens = previa.posicoes.flatMap((p) =>
    // o banco numera os espaços de 1 a 6 (restrição pp_itens_slot_check)
    p.itens.map((i, idx) => ({ posicao_id: p.id, slot: idx + 1, sku: i.sku, caixas: i.caixas })),

  );
  await supabase.from("pp_itens").delete().in(
    "posicao_id",
    previa.posicoes.map((p) => p.id),
  );
  for (const lote of lotes(itens, 400)) {
    const { error } = await supabase.from("pp_itens").insert(lote);
    if (error) throw new Error(error.message);
  }

  await supabase.from("importacoes").insert({
    tipo_base: "porta_palete",
    nome_arquivo: previa.nomeArquivo,
    total_registros: previa.posicoes.length,
    validos: previa.posicoes.length,
    novos: previa.novos,
    alteracoes: previa.alterados,
    removidos: previa.removidos,
    erros: previa.erros.length,
    status: "confirmada",
  });
  registrarAuditoria({
    tipo: "importacao",
    acao: "Importação da planilha do Porta-Palete",
    detalhes: { arquivo: previa.nomeArquivo, posicoes: previa.posicoes.length },
  });

  await idbSet(K_PP, previa.posicoes);
  await idbSet(K_PP_FILE, buffer);
  await registrarFonte("porta_palete", {
    nomeArquivo: previa.nomeArquivo,
    storagePath: caminho,
    sheetName: previa.sheetName,
    codigoCol: previa.colunaSkus,
    headerRow: previa.headerRow,
    resumo: {
      posicoes: previa.posicoes.length,
      skus: previa.posicoes.reduce((n, p) => n + p.itens.length, 0),
      erros: previa.erros.length,
    },
  });
}

/** Cache local primeiro, depois banco central (fonte oficial). */
export async function carregarPortaPalete(): Promise<PosicaoPP[]> {
  await garantirFontes();
  if (!fonteAtiva("porta_palete")) return [];
  const local = ((await idbGet(K_PP)) as PosicaoPP[] | undefined) ?? [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;
  try {
    // paginado: o banco devolve no máximo 1.000 linhas por requisição
    const pos: {
      id: string;
      label: string;
      sheet_row: number | null;
      rua: string | null;
      estrutura: string | null;
      rack: string | null;
      linha: string | null;
      coluna: string | null;
    }[] = [];
    for (let de = 0; ; ) {
      const { data, error } = await supabase
        .from("pp_posicoes")
        .select("id, label, sheet_row, rua, estrutura, rack, linha, coluna")
        .order("sheet_row")
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      pos.push(...data);
      de += data.length;
      if (data.length < 1000) break;
    }
    if (!pos.length) return [];
    const itens: { posicao_id: string; slot: number; sku: string; caixas: number }[] = [];
    for (let de = 0; ; ) {
      const { data } = await supabase
        .from("pp_itens")
        .select("posicao_id, slot, sku, caixas")
        .order("posicao_id")
        .order("slot")
        .range(de, de + 999);
      if (!data?.length) break;
      itens.push(...data);
      de += data.length;
      if (data.length < 1000) break;
    }
    const porPos = new Map<string, ItemPP[]>();
    for (const i of itens) {
      const arr = porPos.get(i.posicao_id) ?? [];
      arr.push({ sku: i.sku, caixas: i.caixas });
      porPos.set(i.posicao_id, arr);
    }
    const out: PosicaoPP[] = pos.map((p) => {
      const endereco: EnderecoPP = {
        rua: p.rua,
        estrutura: p.estrutura,
        rack: p.rack,
        linha: p.linha,
        coluna: p.coluna,
      };
      return {
        id: p.id,
        label: rotuloEndereco(endereco, p.label),
        sheetRow: p.sheet_row,
        ...endereco,
        itens: porPos.get(p.id) ?? [],
      };
    });
    derivarLinhas(out);
    // o que ainda está na fila (feito offline ou não confirmado) prevalece
    const fila = await lerFila();
    for (const p of out) if (fila[p.id]) p.itens = fila[p.id]!;
    await idbSet(K_PP, out);
    void enviarPendentesPP();
    return out;

  } catch {
    return local;
  }
}

/* ------------------------------------------------------------------ *
 * Persistência do Porta-Palete.
 * O cache local é gravado ANTES da rede (bipagem nunca espera conexão) e
 * cada alteração entra numa fila persistente que é reenviada quando a
 * internet volta. Nada é perdido ao sair da aba, recarregar ou ficar offline.
 * ------------------------------------------------------------------ */
type FilaPP = Record<string, ItemPP[]>;

let enviandoPP = false;
let ligadoPP = false;

const lerFila = async (): Promise<FilaPP> => ((await idbGet(K_PP_FILA)) as FilaPP | undefined) ?? {};

/** Reenvia tudo que ainda não chegou ao banco central. */
export async function enviarPendentesPP(): Promise<void> {
  if (enviandoPP) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  enviandoPP = true;
  try {
    let fila = await lerFila();
    for (const [posicaoId, itens] of Object.entries(fila)) {
      const { error: erroDel } = await supabase.from("pp_itens").delete().eq("posicao_id", posicaoId);
      if (erroDel) throw new Error(erroDel.message);
      if (itens.length) {
        const { error } = await supabase
          .from("pp_itens")
          .insert(
            itens
              .slice(0, 6)
              .map((i, idx) => ({ posicao_id: posicaoId, slot: idx + 1, sku: i.sku, caixas: i.caixas })),
          );

        if (error) throw new Error(error.message);
      }
      // relê a fila: o operador pode ter bipado outra coisa enquanto enviávamos
      fila = await lerFila();
      if (JSON.stringify(fila[posicaoId]) === JSON.stringify(itens)) {
        delete fila[posicaoId];
        await idbSet(K_PP_FILA, fila);
      }
    }
  } finally {
    enviandoPP = false;
  }
}

/** Liga o reenvio automático da fila do Porta-Palete. */
export function iniciarSyncPP() {
  if (ligadoPP || typeof window === "undefined") return;
  ligadoPP = true;
  window.addEventListener("online", () => void enviarPendentesPP());
  window.addEventListener("focus", () => void enviarPendentesPP());
}

/** Salva os itens de uma posição (cache imediato + banco). Zero caixas remove o SKU. */
export async function salvarPosicaoPP(pos: PosicaoPP, itens: ItemPP[]): Promise<PosicaoPP> {
  const limpos = itens.filter((i) => i.caixas > 0).map((i) => ({ sku: i.sku, caixas: i.caixas }));

  // 1) cache local primeiro — a operação nunca depende da rede
  const atual = ((await idbGet(K_PP)) as PosicaoPP[] | undefined) ?? [];
  await idbSet(
    K_PP,
    atual.map((p) => (p.id === pos.id ? { ...p, itens: limpos } : p)),
  );

  // 2) fila persistente com o estado final desta posição
  const fila = await lerFila();
  fila[pos.id] = limpos;
  await idbSet(K_PP_FILA, fila);

  registrarAuditoria({
    tipo: "porta_palete",
    acao: "Alteração de posição do Porta-Palete",
    de: celulaDeSkus(pos.itens) || null,
    para: celulaDeSkus(limpos) || null,
    detalhes: { posicao: pos.label, caixas: limpos },
  });

  // 3) envio em segundo plano (se falhar, a fila garante o reenvio)
  await enviarPendentesPP();

  return { ...pos, itens: limpos };
}


/** Exporta a planilha do Porta-Palete preservando o arquivo original. */
export async function exportarPortaPalete(
  posicoes: PosicaoPP[],
): Promise<{ nome: string; url: string } | null> {
  const { data: base } = await supabase
    .from("bases")
    .select("*")
    .eq("id", PP_BASE_ID)
    .maybeSingle();
  if (!base) return null;

  let buf = (await idbGet(K_PP_FILE)) as ArrayBuffer | undefined;
  if (!buf) {
    const { data } = await supabase.storage.from(BUCKET).download(base.storage_path);
    if (!data) return null;
    buf = await data.arrayBuffer();
    await idbSet(K_PP_FILE, buf);
  }

  const changes = posicoes
    .filter((p) => p.sheetRow)
    .map((p) => ({ sheetRow: p.sheetRow!, codigo: celulaDeSkus(p.itens) || null }));
  const blob = await patchWorkbook(buf, base.sheet_name, base.codigo_col, changes);
  registrarAuditoria({ tipo: "exportacao", acao: "Exportação do Porta-Palete" });
  return { nome: nomeArquivoExportado(base.nome_arquivo), url: URL.createObjectURL(blob) };
}

/* ------------------------------------------------------------------ *
 * Estrutura visual do Porta-Palete — 100% derivada da planilha ativa.
 * Nenhum rack, linha ou coluna é fixo no código: tudo vem das posições
 * importadas. Racks somem do mapa quando somem da planilha.
 * ------------------------------------------------------------------ */

/** Ordenação natural: Rack 2 vem antes de Rack 10 (nunca alfabética). */
export const ordemNatural = (a: string, b: string) =>
  a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

export type LinhaPP = { linha: string; posicoes: PosicaoPP[] };
export type BlocoRackPP = {
  key: string;
  rua: string;
  rack: string;
  colunas: string[];
  linhas: LinhaPP[];
  posicoes: PosicaoPP[];
};

const ou = (v: string | null | undefined, alt: string) => (v && v.trim() ? v.trim() : alt);

/**
 * A planilha nem sempre traz uma coluna de LINHA: em muitos arquivos o rack
 * aparece como blocos repetidos de colunas (A..E, A..E, ...). Aqui o sistema
 * INTERPRETA a planilha: dentro de cada Rua+Rack, a n-ésima repetição de uma
 * mesma coluna é a linha n (de baixo para cima). Nada é fixo no código — a
 * quantidade de linhas e colunas continua vindo do próprio arquivo.
 */
export function derivarLinhas(posicoes: PosicaoPP[]): PosicaoPP[] {
  const contador = new Map<string, number>();
  const ordenadas = [...posicoes].sort((a, b) => (a.sheetRow ?? 0) - (b.sheetRow ?? 0));
  for (const p of ordenadas) {
    if (p.linha && p.linha.trim()) continue;
    const chave = `${ou(p.rua ?? p.estrutura, "Porta-Palete")}||${ou(p.rack, "—")}||${ou(p.coluna, "—")}`;
    const n = (contador.get(chave) ?? 0) + 1;
    contador.set(chave, n);
    p.linha = String(n);
    p.label = rotuloEndereco(p, p.label);
  }
  return posicoes;
}


/** Agrupa as posições por Rua → Rack → Linha → Coluna, sempre em ordem natural. */
export function agruparRacksPP(posicoes: PosicaoPP[]): BlocoRackPP[] {
  const mapa = new Map<string, PosicaoPP[]>();
  for (const p of posicoes) {
    const rua = ou(p.rua ?? p.estrutura, "Porta-Palete");
    const rack = ou(p.rack, "—");
    const k = `${rua}||${rack}`;
    const arr = mapa.get(k) ?? [];
    arr.push(p);
    mapa.set(k, arr);
  }
  const blocos: BlocoRackPP[] = [...mapa.entries()].map(([k, lista]) => {
    const [rua = "", rack = ""] = k.split("||");
    const colunas = [...new Set(lista.map((p) => ou(p.coluna, "—")))].sort(ordemNatural);
    // linha mais alta primeiro: 5, 4, 3, 2, 1 (de cima para baixo)
    const nomesLinha = [...new Set(lista.map((p) => ou(p.linha, "—")))].sort((a, b) =>
      ordemNatural(b, a),
    );

    const linhas: LinhaPP[] = nomesLinha.map((linha) => ({
      linha,
      posicoes: lista
        .filter((p) => ou(p.linha, "—") === linha)
        .sort((a, b) => ordemNatural(ou(a.coluna, "—"), ou(b.coluna, "—"))),
    }));
    return {
      key: k,
      rua,
      rack,
      colunas,
      linhas,
      posicoes: linhas.flatMap((l) => l.posicoes),
    };
  });
  return blocos.sort((a, b) => ordemNatural(a.rua, b.rua) || ordemNatural(a.rack, b.rack));
}

/** Rótulo curto de uma posição dentro do rack: Linha x • Coluna y. */
export const rotuloCurtoPP = (p: PosicaoPP) =>
  [p.linha ? `L${p.linha}` : null, p.coluna ? `C${p.coluna}` : null].filter(Boolean).join(" • ") ||
  p.label;
