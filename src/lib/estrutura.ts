/**
 * Estrutura física (Ruas → Racks → Linhas → Colunas → Posições).
 *
 * A PLANILHA DE ENDEREÇAMENTO ATUAL é a fonte oficial da estrutura.
 * Não existe nenhum layout fixo no código: tudo é derivado da planilha
 * confirmada e gravado no banco central (o IndexedDB é apenas cache).
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { BASE_ID, BUCKET, K, criarSnapshot, linhaPosicao } from "./cloud";
import { parseWorkbook } from "./xlsx-io";
import { registrarAuditoria } from "./auditoria";
import { registrarFonte } from "./fontes";
import type { BaseData, Position } from "./types";

export type DiffRua = {
  rua: string;
  anteriores: number;
  novas: number;
  criadas: number;
  removidas: number;
  mantidas: number;
};

export type PosicaoRemovida = { id: string; endereco: string; sku: string | null };

export type PreviaEstrutura = {
  nomeArquivo: string;
  base: BaseData;
  /** posições finais (estrutura nova, já com os SKUs preservados) */
  posicoes: Position[];
  bytes: ArrayBuffer;
  ruasNovas: string[];
  ruasRemovidas: string[];
  racksNovos: string[];
  racksRemovidos: string[];
  criadas: Position[];
  removidas: PosicaoRemovida[];
  mantidas: number;
  removidasComProduto: PosicaoRemovida[];
  porRua: DiffRua[];
};

const rotuloRua = (e: string) => (e ? e.replace(/^(rua)\s*/i, "Rua ") : "Rua —");
const endereco = (p: Position) =>
  `${rotuloRua(p.estacao)} — Rack ${p.rack} — Linha ${p.linha} — Coluna ${p.coluna}`;
const chaveRack = (p: Position) => `${rotuloRua(p.estacao)} — Rack ${p.rack}`;

/**
 * Compara a estrutura atual com a da nova planilha. NADA é gravado aqui.
 * SKUs já endereçados são preservados nas posições que continuam existindo
 * quando a nova planilha não traz código para aquela linha.
 */
export function analisarEstrutura(
  bytes: ArrayBuffer,
  nomeArquivo: string,
  atuais: Position[],
): PreviaEstrutura {
  const base = parseWorkbook(bytes, nomeArquivo);
  const antes = new Map(atuais.map((p) => [p.id, p]));

  const posicoes = base.posicoes.map((p) => {
    const anterior = antes.get(p.id);
    return { ...p, codigo: p.codigo ?? anterior?.codigo ?? null };
  });

  const idsNovos = new Set(posicoes.map((p) => p.id));
  const criadas = posicoes.filter((p) => !antes.has(p.id));
  const removidasPos = atuais.filter((p) => !idsNovos.has(p.id));
  const removidas: PosicaoRemovida[] = removidasPos.map((p) => ({
    id: p.id,
    endereco: endereco(p),
    sku: p.codigo,
  }));

  const ruasAntes = new Set(atuais.map((p) => rotuloRua(p.estacao)));
  const ruasDepois = new Set(posicoes.map((p) => rotuloRua(p.estacao)));
  const racksAntes = new Set(atuais.map(chaveRack));
  const racksDepois = new Set(posicoes.map(chaveRack));

  const ruas = [...new Set([...ruasAntes, ...ruasDepois])].sort();
  const porRua: DiffRua[] = ruas.map((rua) => {
    const a = atuais.filter((p) => rotuloRua(p.estacao) === rua);
    const d = posicoes.filter((p) => rotuloRua(p.estacao) === rua);
    const idsD = new Set(d.map((p) => p.id));
    const idsA = new Set(a.map((p) => p.id));
    return {
      rua,
      anteriores: a.length,
      novas: d.length,
      criadas: d.filter((p) => !idsA.has(p.id)).length,
      removidas: a.filter((p) => !idsD.has(p.id)).length,
      mantidas: d.filter((p) => idsA.has(p.id)).length,
    };
  });

  return {
    nomeArquivo,
    base: { ...base, posicoes },
    posicoes,
    bytes,
    ruasNovas: [...ruasDepois].filter((r) => !ruasAntes.has(r)).sort(),
    ruasRemovidas: [...ruasAntes].filter((r) => !ruasDepois.has(r)).sort(),
    racksNovos: [...racksDepois].filter((r) => !racksAntes.has(r)).sort(),
    racksRemovidos: [...racksAntes].filter((r) => !racksDepois.has(r)).sort(),
    criadas,
    removidas,
    mantidas: posicoes.length - criadas.length,
    removidasComProduto: removidas.filter((r) => r.sku),
    porRua,
  };
}

const pedacos = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/**
 * Aplica a nova estrutura: snapshot → planilha oficial → posições → remoções.
 * O histórico e a auditoria NUNCA são apagados.
 */
export async function confirmarEstrutura(
  previa: PreviaEstrutura,
  onPasso?: (texto: string) => void,
): Promise<void> {
  onPasso?.("Criando backup local");
  await criarSnapshot(`estrutura:${previa.nomeArquivo}`);

  // 1. Versão de histórico da planilha anterior + nova planilha oficial
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  const caminhoHistorico = `historico/${BASE_ID}-${carimbo}.xlsx`;
  const { data: baseAtual } = await supabase
    .from("bases")
    .select("storage_path, nome_arquivo")
    .eq("id", BASE_ID)
    .maybeSingle();
  if (baseAtual?.storage_path) {
    const { data: antigo } = await supabase.storage.from(BUCKET).download(baseAtual.storage_path);
    if (antigo)
      await supabase.storage.from(BUCKET).upload(caminhoHistorico, await antigo.arrayBuffer(), {
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        upsert: true,
      });
  }

  onPasso?.("Enviando a nova planilha oficial");
  const caminho = `original/${BASE_ID}.xlsx`;
  const up = await supabase.storage.from(BUCKET).upload(caminho, previa.bytes, {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    upsert: true,
  });
  if (up.error) throw new Error(`Falha ao enviar a planilha: ${up.error.message}`);

  const { error: eBase } = await supabase.from("bases").upsert({
    id: BASE_ID,
    nome_arquivo: previa.base.nomeArquivoOriginal,
    storage_path: caminho,
    sheet_name: previa.base.sheetName,
    codigo_col: previa.base.codigoColLetter,
    header_row: previa.base.headerRow,
  });
  if (eBase) throw new Error(`Falha ao registrar a planilha: ${eBase.message}`);

  // 2. Posições da nova estrutura
  let feitas = 0;
  for (const lote of pedacos(previa.posicoes, 500)) {
    const { error } = await supabase.from("posicoes").upsert(lote.map(linhaPosicao));
    if (error) throw new Error(`Falha ao gravar posições: ${error.message}`);
    feitas += lote.length;
    onPasso?.(`Gravando posições ${feitas}/${previa.posicoes.length}`);
  }

  // 3. Remoções — saem da estrutura ATIVA (histórico/auditoria preservados)
  if (previa.removidas.length) {
    onPasso?.("Removendo posições que não existem mais");
    for (const lote of pedacos(previa.removidas.map((r) => r.id), 200)) {
      const { error } = await supabase.from("posicoes").delete().in("id", lote);
      if (error) throw new Error(`Falha ao remover posições: ${error.message}`);
    }
    for (const r of previa.removidasComProduto)
      registrarAuditoria({
        tipo: "importacao",
        acao: "POSIÇÃO REMOVIDA COM PRODUTO",
        sku: r.sku,
        de: r.endereco,
        para: null,
      });
  }

  // 4. Registro da importação estrutural
  await supabase.from("importacoes").insert({
    tipo_base: "enderecamento",
    nome_arquivo: previa.nomeArquivo,
    total_registros: previa.posicoes.length,
    validos: previa.posicoes.length,
    novos: previa.criadas.length,
    alteracoes: previa.mantidas,
    removidos: previa.removidas.length,
    erros: 0,
    status: "confirmada",
  });
  registrarAuditoria({
    tipo: "importacao",
    acao: "NOVA ESTRUTURA CONFIRMADA",
    detalhes: {
      arquivo: previa.nomeArquivo,
      posicoes: previa.posicoes.length,
      criadas: previa.criadas.length,
      removidas: previa.removidas.length,
      ruasNovas: previa.ruasNovas,
      racksNovos: previa.racksNovos,
      historico: caminhoHistorico,
    },
  });

  await registrarFonte("enderecamento", {
    nomeArquivo: previa.base.nomeArquivoOriginal,
    storagePath: caminho,
    sheetName: previa.base.sheetName,
    codigoCol: previa.base.codigoColLetter,
    headerRow: previa.base.headerRow,
    resumo: {
      posicoes: previa.posicoes.length,
      ruas: new Set(previa.posicoes.map((p) => p.estacao)).size,
      racks: new Set(previa.posicoes.map((p) => `${p.estacao}|${p.rack}`)).size,
      enderecados: previa.posicoes.filter((p) => p.codigo).length,
    },
  });

  // 5. Cache local: substitui integralmente (o cache antigo nunca sobrescreve)
  await idbSet(K.ORIGINAL, previa.bytes);
  const cache = await idbGet<{ produtos?: unknown }>(K.BASE);
  await idbSet(K.BASE, {
    base: previa.base,
    posicoes: previa.posicoes,
    produtos: (cache?.produtos as unknown[]) ?? [],
  });
}
