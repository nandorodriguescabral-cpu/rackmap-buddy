/**
 * Caixas Fechadas — a planilha BAIXADA (.xlsx) é o banco de dados operacional.
 *
 * A última planilha importada é sempre a fonte oficial. O banco e o IndexedDB
 * são apenas espelhos rápidos dos dados desse arquivo.
 */
import * as XLSX from "xlsx";
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import type { EspacoCaixa } from "./caixas.functions";
import { serialParaIso } from "./caixas.functions";
import { registrarAuditorias, type EventoAuditoria } from "./auditoria";
import { substituirCacheCaixas } from "./caixas";
import {
  substituirCacheStatusEspacosCaixas,
  type MapaStatusEspacos,
} from "./caixas-espacos";

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

export type ColunasCaixas = {
  codigo: number;
  descricao: number;
  validade: number;
  endereco: number;
  status: number;
  resp: number;
};

export type PrioridadeEnderecoCaixas = "sistema" | "planilha";

export type PreviaCaixas = {
  nomeArquivo: string;
  prioridade: PrioridadeEnderecoCaixas;
  aba: string;
  espacos: EspacoCaixa[];
  novos: number;
  atualizados: number;
  removidos: number;
  produtosDescartados: number;
  cols: ColunasCaixas;
  buffer: ArrayBuffer;
};

/** Molde da PLANILHA 1 (banco operacional) guardado no aparelho. */
export type ModeloOperacional = {
  nomeArquivo: string;
  aba: string;
  cols: ColunasCaixas;
  buffer: ArrayBuffer;
  importadoEm: string;
};

const K_MODELO = "rocco.caixas.modelo";
const BUCKET_MODELOS = "planilhas";

export const lerModeloOperacional = async (): Promise<ModeloOperacional | null> => {
  // O arquivo central é a fonte oficial: qualquer navegador/dispositivo baixa
  // a versão mais recente. O IndexedDB só funciona como cache offline.
  try {
    const { data: fonte, error: erroFonte } = await supabase
      .from("fontes")
      .select("ativa, nome_arquivo, storage_path, sheet_name, resumo, importado_em")
      .eq("id", "caixas_fechadas")
      .maybeSingle();
    if (erroFonte) throw new Error(erroFonte.message);
    if (fonte && !fonte.ativa) {
      await idbDel(K_MODELO);
      return null;
    }
    if (fonte?.ativa && fonte.storage_path) {
      const { data, error } = await supabase.storage.from(BUCKET_MODELOS).download(fonte.storage_path);
      if (error) throw new Error(error.message);
      if (!data) throw new Error("O modelo do Porta-Palete não foi encontrado no armazenamento.");
      const resumo = (fonte.resumo ?? {}) as Record<string, unknown>;
      const cols = resumo["cols"] as ColunasCaixas | undefined;
      if (!cols) throw new Error("Os metadados do modelo do Porta-Palete estão incompletos.");
      const modelo = validarModeloOperacional({
        nomeArquivo: fonte.nome_arquivo,
        aba: fonte.sheet_name,
        cols,
        buffer: await data.arrayBuffer(),
        importadoEm: fonte.importado_em ?? "",
      });
      await idbSet(K_MODELO, modelo);
      return modelo;
    }
  } catch (erro) {
    // Sem conexão, usa a cópia local já validada.
    const local = (await idbGet(K_MODELO)) as ModeloOperacional | undefined;
    if (local) {
      try { return validarModeloOperacional(local); } catch { /* ignore invalid local cache */ }
    }
    throw erro;
  }
  const local = (await idbGet(K_MODELO)) as ModeloOperacional | undefined;
  if (!local) return null;
  return validarModeloOperacional(local);
};

/** Impede que um modelo vazio/corrompido seja usado na exportação. */
const validarModeloOperacional = (m: ModeloOperacional) => {
  const wb = XLSX.read(m.buffer, { type: "array", bookSheets: false });
  const ws = wb.Sheets[m.aba];
  if (!ws) throw new Error("A aba do modelo de Caixas Fechadas não foi encontrada.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  // sheet_to_json numera as colunas a partir da primeira coluna da planilha
  // (ex.: B1), mas m.cols guarda colunas absolutas (A = 0): aplica o deslocamento.
  const deslocCol = XLSX.utils.decode_range(ws["!ref"] ?? "A1").s.c;
  const codigo = m.cols.codigo - deslocCol;
  const endereco = m.cols.endereco - deslocCol;
  const temCodigo = rows.some((row) => ["codigo", "codigos", "codigomaterial"].includes(norm(row?.[codigo])));
  const temEndereco = rows.some((row) => norm(row?.[endereco]) === "endereco");
  const registros = rows.filter((row) => String(row?.[endereco] ?? "").trim() && norm(row?.[endereco]) !== "endereco").length;
  if (!temCodigo || !temEndereco || registros === 0) throw new Error("O modelo armazenado de Caixas Fechadas está vazio ou inválido.");
  return m;
};
const guardarModeloOperacional = (m: ModeloOperacional) => idbSet(K_MODELO, m);

/**
 * Limpa somente os dados dos produtos de um rack exato no arquivo-modelo,
 * preservando endereços e linhas para manter os demais racks intactos.
 */
export async function removerRackDoModeloOperacional(rack: string): Promise<number> {
  const rackExato = rack.trim();
  if (!rackExato) throw new Error("Rack inválido para atualizar a planilha-modelo.");

  const { data: fonte, error: erroFonte } = await supabase
    .from("fontes")
    .select("ativa, nome_arquivo, storage_path, sheet_name, resumo, importado_em")
    .eq("id", "porta_palete")
    .maybeSingle();
  if (erroFonte) throw new Error(erroFonte.message);
  if (!fonte?.ativa || !fonte.storage_path) return 0;

  const { data: arquivo, error: erroDownload } = await supabase.storage
    .from(BUCKET_MODELOS)
    .download(fonte.storage_path);
  if (erroDownload) throw new Error(`Falha ao abrir a planilha-modelo: ${erroDownload.message}`);
  if (!arquivo) throw new Error("A planilha-modelo do Porta-Palete não foi encontrada.");

  const bufferOriginal = await arquivo.arrayBuffer();
  const wb = XLSX.read(bufferOriginal, { type: "array", cellDates: true });
  const nomeAba = fonte.sheet_name;
  const ws = wb.Sheets[nomeAba];
  if (!ws) throw new Error("A aba de endereçamento não foi encontrada na planilha-modelo.");

  const resumo = (fonte.resumo ?? {}) as Record<string, unknown>;
  const cols = resumo["cols"] as ColunasCaixas | undefined;
  if (!cols || typeof cols.endereco !== "number" || cols.endereco < 0)
    throw new Error("A coluna de endereço da planilha-modelo não está identificada.");

  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  let removidas = 0;
  for (let linha = range.s.r; linha <= range.e.r; linha++) {
    const celulaEndereco = ws[XLSX.utils.encode_cell({ r: linha, c: cols.endereco })];
    const endereco = String(celulaEndereco?.v ?? "").trim();
    if (!endereco) continue;
    const rackDaLinha = partesEndereco(endereco).rack.trim();
    if (rackDaLinha.toLowerCase() !== rackExato.toLowerCase()) continue;

    // Preserva endereço e estrutura; limpa apenas os dados do produto.
    const colunasParaLimpar = [cols.codigo, cols.descricao, cols.validade, cols.resp]
      .filter((coluna) => Number.isInteger(coluna) && coluna >= 0);
    for (const coluna of colunasParaLimpar) {
      const chaveCelula = XLSX.utils.encode_cell({ r: linha, c: coluna });
      const celula = ws[chaveCelula];
      if (!celula) continue;
      celula.v = "";
      celula.t = "s";
      delete celula.f;
      delete celula.w;
    }
    if (cols.status >= 0) {
      const chaveStatus = XLSX.utils.encode_cell({ r: linha, c: cols.status });
      const celulaStatus = ws[chaveStatus];
      if (celulaStatus) {
        celulaStatus.v = "Disponivel";
        celulaStatus.t = "s";
        delete celulaStatus.f;
        delete celulaStatus.w;
      }
    }
    removidas++;
  }

  if (!removidas) return 0;

  const novoBuffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  const agora = new Date().toISOString();
  const novoCaminho = `original/caixas-fechadas/modelo-${Date.now()}.xlsx`;
  const { error: erroUpload } = await supabase.storage
    .from(BUCKET_MODELOS)
    .upload(novoCaminho, novoBuffer, {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      upsert: true,
    });
  if (erroUpload) throw new Error(`Falha ao atualizar a planilha-modelo: ${erroUpload.message}`);

  const novoResumo = {
    ...resumo,
    cols,
    registros: Number(resumo["registros"] ?? 0),
  };
  const { error: erroAtualizarFonte } = await supabase
    .from("fontes")
    .update({
      storage_path: novoCaminho,
      resumo: novoResumo as never,
      importado_em: agora,
    })
    .eq("id", "porta_palete");
  if (erroAtualizarFonte) {
    await supabase.storage.from(BUCKET_MODELOS).remove([novoCaminho]);
    throw new Error(`Produtos limpos no sistema, mas não consegui atualizar a planilha-modelo: ${erroAtualizarFonte.message}`);
  }

  await guardarModeloOperacional({
    nomeArquivo: fonte.nome_arquivo,
    aba: nomeAba,
    cols,
    buffer: novoBuffer,
    importadoEm: agora,
  });
  return removidas;
}

export type ResumoBancoCaixas = {
  registros: number;
  ultimaImportacao: string | null;
};

const chave = (endereco: string, slot: number) => `${endereco.trim().toUpperCase()}#${slot}`;

function partesEndereco(endereco: string) {
  const m = endereco.trim().match(/^\s*Rack\s*(\w+)\s*-\s*(\w)(\w)\s*$/i);
  if (m) return { rack: m[1]!, linha: m[2]!, coluna: m[3]! };
  const partes = endereco.split("-");
  return {
    rack: (partes[0] ?? endereco).replace(/^rack/i, "").trim() || "—",
    linha: (partes[1] ?? "").slice(0, 1) || "—",
    coluna: (partes[1] ?? "").slice(1) || "—",
  };
}

/** Lê o arquivo e monta os espaços, resolvendo a descrição pela aba Base. */
export function lerPlanilhaCaixas(buffer: ArrayBuffer, nomeArquivo: string) {
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });

  // aba de endereçamento = a que tem as colunas Código/Endereço
  let abaEnd = "";
  let linhas: unknown[][] = [];
  let primeiraLinhaDados = 2;
  let deslocCol = 0;
  let cols = { codigo: -1, descricao: -1, validade: -1, endereco: -1, status: -1, resp: -1 };
  for (const nome of wb.SheetNames) {
    const dados = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome]!, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });
    const indiceCabecalho = dados.slice(0, 50).findIndex((linha) => {
      const cabecalho = (linha ?? []).map(norm);
      return (
        cabecalho.indexOf("endereco") >= 0 &&
        cabecalho.some((c) => c === "codigo" || c === "codigos" || c === "codigomaterial")
      );
    });
    if (indiceCabecalho < 0) continue;
    // a planilha pode começar fora da célula A1 (ex.: B2): ajusta para colunas/linhas reais
    const inicio = XLSX.utils.decode_range(wb.Sheets[nome]!["!ref"] ?? "A1").s;
    const cabecalho = (dados[indiceCabecalho] ?? []).map(norm);
    const iEndereco = cabecalho.indexOf("endereco");
    const iCodigo = cabecalho.findIndex((c) => c === "codigo" || c === "codigos" || c === "codigomaterial");
    if (iEndereco >= 0 && iCodigo >= 0) {
      abaEnd = nome;
      linhas = dados.slice(indiceCabecalho + 1);
      primeiraLinhaDados = inicio.r + indiceCabecalho + 2;
      cols = {
        codigo: iCodigo,
        descricao: cabecalho.findIndex((c) => c.startsWith("descricao") || c === "nomematerial"),
        validade: cabecalho.indexOf("validade"),
        endereco: iEndereco,
        status: cabecalho.findIndex((c) => c === "status" || c === "situacao"),
        resp: cabecalho.findIndex((c) => c.startsWith("responsavel")),
      };
      deslocCol = inicio.c;
      break;
    }
  }
  if (!abaEnd) throw new Error("Não encontrei uma aba com as colunas Código e Endereço.");

  // aba Base: código -> descrição
  const descricoes = new Map<string, string>();
  for (const nome of wb.SheetNames) {
    if (nome === abaEnd) continue;
    const dados = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome]!, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    });
    const cabecalho = (dados[0] ?? []).map(norm);
    const iCod = cabecalho.findIndex((c) => c === "codigomaterial" || c === "codigo");
    const iNome = cabecalho.findIndex((c) => c === "nomematerial" || c.startsWith("descricao"));
    if (iCod < 0 || iNome < 0) continue;
    for (const l of dados.slice(1)) {
      const cod = codigoTexto(l?.[iCod]);
      if (cod) descricoes.set(cod, String(l?.[iNome] ?? "").trim());
    }
  }

  const contador = new Map<string, number>();
  const espacos: EspacoCaixa[] = [];
  linhas.forEach((l, i) => {
    const endereco = String(l?.[cols.endereco] ?? "").trim();
    if (!endereco) return;
    const slot = (contador.get(endereco) ?? 0) + 1;
    contador.set(endereco, slot);
    const { rack, linha, coluna } = partesEndereco(endereco);
    const sku = codigoTexto(l?.[cols.codigo]);
    const bruta = cols.descricao >= 0 ? String(l?.[cols.descricao] ?? "").trim() : "";
    const descricao = bruta.startsWith("=") || !bruta ? (descricoes.get(sku) ?? "") : bruta;
    espacos.push({
      sheetRow: primeiraLinhaDados + i,
      endereco,
      rack,
      linha,
      coluna,
      slot,
      sku,
      descricao,
      validade: validadeDaCelula(cols.validade >= 0 ? l?.[cols.validade] : null),
      status: cols.status >= 0 ? String(l?.[cols.status] ?? "").trim() : "",
      responsavel: cols.resp >= 0 ? String(l?.[cols.resp] ?? "").trim() : "",
      reembalada: false,
      quantidadeUnidadesCaixa: null,
    });
  });

  // colunas absolutas da planilha (A = 0), usadas na exportação célula a célula
  const abs = (i: number) => (i >= 0 ? i + deslocCol : -1);
  const colsAbs = {
    codigo: abs(cols.codigo),
    descricao: abs(cols.descricao),
    validade: abs(cols.validade),
    endereco: abs(cols.endereco),
    status: abs(cols.status),
    resp: abs(cols.resp),
  };
  return { aba: abaEnd, nomeArquivo, espacos, cols: colsAbs };
}

const codigoTexto = (v: unknown) => {
  if (v == null) return "";
  if (typeof v === "number") return String(Math.round(v));
  return String(v).trim();
};

const validadeDaCelula = (v: unknown): string | null => {
  if (v instanceof Date)
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-01`;
  return serialParaIso(v);
};

/** Analisa a nova fonte oficial e informa quantas linhas serão substituídas. */
export async function analisarPlanilhaCaixas(
  buffer: ArrayBuffer,
  nomeArquivo: string,
  prioridade: PrioridadeEnderecoCaixas = "planilha",
): Promise<PreviaCaixas> {
  const { aba, espacos: espacosPlanilha, cols } = lerPlanilhaCaixas(buffer, nomeArquivo);

  // Códigos escritos diretamente na planilha também precisam existir na Base Geral.
  const codigosImportados = [...new Set(espacosPlanilha.map((e) => e.sku).filter(Boolean))];
  if (codigosImportados.length) {
    const { data: fonteBase, error: erroFonteBase } = await supabase
      .from("fontes").select("ativa").eq("id", "base_geral").maybeSingle();
    if (erroFonteBase) throw new Error(erroFonteBase.message);
    if (!fonteBase?.ativa)
      throw new Error("A Base Geral precisa estar ativa para importar códigos no Porta-Palete.");
    const encontrados = new Set<string>();
    for (let i = 0; i < codigosImportados.length; i += 500) {
      const lote = codigosImportados.slice(i, i + 500);
      const { data, error } = await supabase.from("produtos").select("sku").in("sku", lote);
      if (error) throw new Error(`Falha ao validar os códigos da planilha: ${error.message}`);
      for (const produto of data ?? []) encontrados.add(produto.sku);
    }
    const desconhecidos = codigosImportados.filter((sku) => !encontrados.has(sku));
    if (desconhecidos.length)
      throw new Error(`A planilha contém ${desconhecidos.length} código(s) que não existem na Base Geral: ${desconhecidos.slice(0, 10).join(", ")}${desconhecidos.length > 10 ? "..." : ""}. Nenhuma alteração foi aplicada.`);
  }

  const atuais = await lerBancoCaixas();
  const atuaisPorEndereco = new Map(atuais.map((e) => [chave(e.endereco, e.slot), e]));
  const atuaisPorSku = new Map<string, EspacoCaixa[]>();
  for (const atual of atuais) {
    if (!atual.sku) continue;
    const fila = atuaisPorSku.get(atual.sku) ?? [];
    fila.push(atual);
    atuaisPorSku.set(atual.sku, fila);
  }
  // SKU repetido é conciliado por ocorrência, na ordem original da planilha.
  const ocorrencias = new Map<string, number>();
  let produtosDescartados = 0;
  const espacos = espacosPlanilha.map((recebido) => {
    if (recebido.sku && prioridade === "sistema") {
      const indice = ocorrencias.get(recebido.sku) ?? 0;
      ocorrencias.set(recebido.sku, indice + 1);
      const atual = atuaisPorSku.get(recebido.sku)?.[indice];
      if (atual) {
        return {
          ...recebido,
          endereco: atual.endereco,
          rack: atual.rack,
          linha: atual.linha,
          coluna: atual.coluna,
          slot: atual.slot,
          reembalada: atual.reembalada,
          quantidadeUnidadesCaixa: atual.quantidadeUnidadesCaixa,
        };
      }
      // Em "Sistema prevalece", um SKU sem ocorrência correspondente no
      // cadastro atual não faz parte da base operacional: limpa o produto,
      // mas mantém a posição física da planilha como espaço disponível.
      produtosDescartados++;
      return {
        ...recebido,
        sku: "",
        descricao: "",
        validade: null,
        status: "Disponivel",
        responsavel: "",
        reembalada: false,
        quantidadeUnidadesCaixa: null,
      };
    }
    // Célula que já veio vazia não apaga um produto cadastrado no mesmo endereço.
    const atualMesmoEspaco = atuaisPorEndereco.get(chave(recebido.endereco, recebido.slot));
    if (!recebido.sku) {
      if (atualMesmoEspaco?.sku) return { ...recebido, sku: atualMesmoEspaco.sku,
        descricao: atualMesmoEspaco.descricao || recebido.descricao, validade: atualMesmoEspaco.validade,
        status: atualMesmoEspaco.status, responsavel: atualMesmoEspaco.responsavel,
        reembalada: atualMesmoEspaco.reembalada, quantidadeUnidadesCaixa: atualMesmoEspaco.quantidadeUnidadesCaixa };
    }
    if (recebido.sku && atualMesmoEspaco?.sku === recebido.sku) {
      return { ...recebido, reembalada: atualMesmoEspaco.reembalada, quantidadeUnidadesCaixa: atualMesmoEspaco.quantidadeUnidadesCaixa };
    }
    return recebido;
  });

  // Impede que a prioridade do sistema coloque dois produtos na mesma posição.
  const ocupacoes = new Map<string, EspacoCaixa>();
  for (const espaco of espacos) {
    const id = chave(espaco.endereco, espaco.slot);
    const anterior = ocupacoes.get(id);
    if (anterior && anterior.sku !== espaco.sku)
      throw new Error(`Conflito de endereçamento: ${espaco.endereco} (posição ${espaco.slot}) ficaria com os SKUs ${anterior.sku || "vazio"} e ${espaco.sku || "vazio"}. Nenhuma alteração foi aplicada.`);
    ocupacoes.set(id, espaco);
  }

  const existentes = new Set(atuais.map((e) => chave(e.endereco, e.slot)));
  const recebidos = new Set(espacos.map((e) => chave(e.endereco, e.slot)));
  let atualizados = 0;
  for (const e of espacos) if (existentes.has(chave(e.endereco, e.slot))) atualizados++;
  return {
    nomeArquivo, aba, prioridade, espacos, cols, buffer,
    atualizados, novos: espacos.length - atualizados,
    removidos: atuais.filter((e) => !recebidos.has(chave(e.endereco, e.slot))).length,
    produtosDescartados,
  };
}

/** Lê o banco interno completo (paginado). */
export async function lerBancoCaixas(): Promise<EspacoCaixa[]> {
  const linhas: Record<string, unknown>[] = [];
  for (let de = 0; ; ) {
    const { data, error } = await supabase
      .from("caixas_fechadas")
      .select("*")
      .order("sheet_row")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    linhas.push(...(data as Record<string, unknown>[]));
    de += data.length;
    if (data.length < 1000) break;
  }
  return linhas.map((r) => ({
    sheetRow: Number(r["sheet_row"]),
    endereco: String(r["endereco"] ?? ""),
    rack: String(r["rack"] ?? ""),
    linha: String(r["linha"] ?? ""),
    coluna: String(r["coluna"] ?? ""),
    slot: Number(r["slot"] ?? 1),
    sku: String(r["sku"] ?? ""),
    descricao: String(r["descricao"] ?? ""),
    validade: (r["validade"] as string | null) ?? null,
    status: String(r["status"] ?? ""),
    responsavel: String(r["responsavel"] ?? ""),
    reembalada: Boolean(r["reembalada"] ?? false),
    quantidadeUnidadesCaixa: r["quantidade_unidades_caixa"] == null ? null : Number(r["quantidade_unidades_caixa"]),
  }));
}

/**
 * Compara cada espaço físico individualmente. Um SKU repetido em outros slots
 * nunca é tratado como se fosse o endereço anterior desta ocorrência.
 */
function eventosDeAlteracaoCaixas(antes: EspacoCaixa[], depois: EspacoCaixa[], acao: string, considerarRemocoes = true): EventoAuditoria[] {
  const chave = (e: EspacoCaixa) => `${e.endereco}||${e.slot}`;
  const mapaAntes = new Map(antes.map((e) => [chave(e), e]));
  const mapaDepois = new Map(depois.map((e) => [chave(e), e]));
  const chaves = new Set([...mapaAntes.keys(), ...mapaDepois.keys()]);
  const eventos: EventoAuditoria[] = [];

  for (const id of chaves) {
    const antigo = mapaAntes.get(id);
    const novo = mapaDepois.get(id);
    // A restauração atual faz upsert e não apaga espaços ausentes no backup.
    // Portanto, não registrar remoção para uma linha que o banco mantém.
    if (!novo && !considerarRemocoes) continue;
    const codigoAnterior = antigo?.sku?.trim() || "";
    const codigoNovo = novo?.sku?.trim() || "";
    if (codigoAnterior === codigoNovo) continue;
    const base = novo ?? antigo!;
    const local = `${base.endereco} • espaço ${base.slot}`;
    eventos.push({
      tipo: "porta_palete",
      acao: codigoAnterior && codigoNovo
        ? `${acao}: troca de código`
        : codigoNovo
          ? `${acao}: inclusão de código`
          : `${acao}: retirada de código`,
      sku: codigoNovo || codigoAnterior || null,
      de: codigoAnterior ? local : `Espaço vazio — ${local}`,
      para: codigoNovo ? local : `Espaço vazio — ${local}`,
      detalhes: {
        endereco: base.endereco,
        rack: base.rack,
        linha: base.linha,
        coluna: base.coluna,
        slot: base.slot,
        codigoAnterior,
        codigoNovo,
        statusAnterior: antigo?.status ?? "",
        statusNovo: novo?.status ?? "",
      },
    });
  }
  return eventos;
}

const linhaBanco = (e: EspacoCaixa, agora: string) => ({
  sheet_row: e.sheetRow,
  endereco: e.endereco,
  rack: e.rack,
  linha: e.linha,
  coluna: e.coluna,
  slot: e.slot,
  sku: e.sku,
  descricao: e.descricao,
  validade: e.validade,
  status: e.status,
  responsavel: e.responsavel,
  reembalada: e.reembalada ?? false,
  quantidade_unidades_caixa: e.quantidadeUnidadesCaixa ?? null,
  updated_at: agora,
});

const gravarEmLotes = async (tabela: "caixas_fechadas" | "caixas_fechadas_espacos", registros: Record<string, unknown>[]) => {
  for (let i = 0; i < registros.length; i += 500) {
    const { error } = await supabase.from(tabela).insert(registros.slice(i, i + 500) as never);
    if (error) throw new Error(error.message);
  }
};

/**
 * Substitui integralmente o espelho operacional pela última planilha importada.
 * Em caso de falha, restaura os registros anteriores e não troca o arquivo-modelo.
 */
export async function importarBancoCaixas(
  previa: PreviaCaixas,
  aoProgredir?: (feitos: number, total: number) => void,
): Promise<number> {
  // Publica primeiro o modelo original na nuvem. Se o upload falhar,
  // interrompe antes de substituir os registros operacionais.
  const caminhoModelo = `original/caixas-fechadas/modelo-${Date.now()}.xlsx`;
  const { error: erroUploadModelo } = await supabase.storage
    .from(BUCKET_MODELOS)
    .upload(caminhoModelo, previa.buffer, {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      upsert: true,
    });
  if (erroUploadModelo) throw new Error(`Falha ao salvar o modelo do Porta-Palete na nuvem: ${erroUploadModelo.message}`);

  const atuais = await lerBancoCaixas();
  const fisicosAtuais: Record<string, unknown>[] = [];
  for (let de = 0; ; ) {
    const { data, error } = await supabase
      .from("caixas_fechadas_espacos")
      .select("*")
      .order("sheet_row")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    fisicosAtuais.push(...(data as Record<string, unknown>[]));
    de += data.length;
    if (data.length < 1000) break;
  }
  const agora = new Date().toISOString();
  const registros = previa.espacos.map((e) => linhaBanco(e, agora));
  const fisicosNovos = previa.espacos.map((e) => ({
    sheet_row: e.sheetRow,
    endereco: e.endereco,
    rack: e.rack,
    linha: e.linha,
    coluna: e.coluna,
    slot: e.slot,
    status_fisico: e.sku ? "ocupada" : "livre",
    updated_at: agora,
  }));

  try {
    const { error: erroApagarFisicos } = await supabase
      .from("caixas_fechadas_espacos")
      .delete()
      .gte("sheet_row", 0);
    if (erroApagarFisicos) throw new Error(erroApagarFisicos.message);
    const { error: erroApagarCaixas } = await supabase
      .from("caixas_fechadas")
      .delete()
      .gte("sheet_row", 0);
    if (erroApagarCaixas) throw new Error(erroApagarCaixas.message);

    for (let i = 0; i < registros.length; i += 500) {
      const { error } = await supabase
        .from("caixas_fechadas")
        .insert(registros.slice(i, i + 500) as never);
      if (error) throw new Error(error.message);
      aoProgredir?.(Math.min(i + 500, registros.length), registros.length);
    }
    await gravarEmLotes("caixas_fechadas_espacos", fisicosNovos);
  } catch (erro) {
    await supabase.from("caixas_fechadas_espacos").delete().gte("sheet_row", 0);
    await supabase.from("caixas_fechadas").delete().gte("sheet_row", 0);
    if (atuais.length) await gravarEmLotes("caixas_fechadas", atuais.map((e) => linhaBanco(e, agora)));
    if (fisicosAtuais.length)
      await gravarEmLotes("caixas_fechadas_espacos", fisicosAtuais);
    throw erro;
  }

  const { error: erroFonte } = await supabase.from("fontes").upsert({
    id: "caixas_fechadas",
    ativa: true,
    nome_arquivo: previa.nomeArquivo,
    storage_path: caminhoModelo,
    sheet_name: previa.aba,
    codigo_col: String(previa.cols.codigo),
    header_row: 1,
    resumo: { cols: previa.cols, registros: registros.length } as never,
    importado_em: agora,
  });
  if (erroFonte) throw new Error(`Dados importados, mas não foi possível registrar o modelo na nuvem: ${erroFonte.message}`);

  // Só registra diferenças depois que a substituição da base foi concluída.
  registrarAuditorias(eventosDeAlteracaoCaixas(atuais, previa.espacos, "Importação de planilha"));

  await Promise.all([
    guardarModeloOperacional({
      nomeArquivo: previa.nomeArquivo,
      aba: previa.aba,
      cols: previa.cols,
      buffer: previa.buffer,
      importadoEm: agora,
    }),
    substituirCacheCaixas(previa.espacos),
    substituirCacheStatusEspacosCaixas(
      Object.fromEntries(
        fisicosNovos.map((item) => [item.sheet_row, item.status_fisico]),
      ) as MapaStatusEspacos,
    ),
  ]);

  registrarAuditorias(eventosDeAlteracaoCaixas(atuais, previa.espacos, "Restauração de backup", false));
  return registros.length;
}

/** Resumo mostrado na aba Importação. */
export async function resumoBancoCaixas(): Promise<ResumoBancoCaixas> {
  const { count, error } = await supabase
    .from("caixas_fechadas")
    .select("sheet_row", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  const { data } = await supabase
    .from("caixas_fechadas")
    .select("updated_at")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return {
    registros: count ?? 0,
    ultimaImportacao: (data?.updated_at as string | undefined) ?? null,
  };
}

/* ---------------- backup / restauração ---------------- */

export async function baixarBackupCaixas(): Promise<number> {
  const caixas = await lerBancoCaixas();
  const { data: fisicos } = await supabase
    .from("caixas_fechadas_espacos")
    .select("*")
    .order("sheet_row");
  const conteudo = JSON.stringify({ versao: 1, criadoEm: new Date().toISOString(), caixas, fisicos });
  const url = URL.createObjectURL(new Blob([conteudo], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-caixas-fechadas-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return caixas.length;
}

export async function restaurarBackupCaixas(texto: string): Promise<number> {
  const dados = JSON.parse(texto) as {
    caixas?: EspacoCaixa[];
    fisicos?: Record<string, unknown>[];
  };
  const caixas = dados.caixas ?? [];
  if (!caixas.length) throw new Error("Backup sem registros de caixas.");
  const atuais = await lerBancoCaixas();
  const agora = new Date().toISOString();
  const registros = caixas.map((e) => ({
    sheet_row: e.sheetRow,
    endereco: e.endereco,
    rack: e.rack,
    linha: e.linha,
    coluna: e.coluna,
    slot: e.slot,
    sku: e.sku,
    descricao: e.descricao,
    validade: e.validade,
    status: e.status || "Disponivel",
    responsavel: e.responsavel,
    updated_at: agora,
  }));
  for (let i = 0; i < registros.length; i += 500) {
    const { error } = await supabase
      .from("caixas_fechadas")
      .upsert(registros.slice(i, i + 500) as never, { onConflict: "sheet_row" });
    if (error) throw new Error(error.message);
  }
  if (dados.fisicos?.length) {
    for (let i = 0; i < dados.fisicos.length; i += 500) {
      const { error } = await supabase
        .from("caixas_fechadas_espacos")
        .upsert(dados.fisicos.slice(i, i + 500) as never, { onConflict: "sheet_row" });
      if (error) throw new Error(error.message);
    }
  }
  return registros.length;
}
