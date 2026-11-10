/**
 * Movimentação de estoque.
 *
 * Compara a Base Geral anterior com a nova a cada importação e registra
 * entradas (quantidade que subiu) e reduções (quantidade que caiu).
 * Nada aqui altera o Endereçamento Oficial nem o Dinâmico.
 */
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./auth";
import type { Material, PreviaImportacao } from "./materiais";
import type { Position } from "./types";
import type { Material } from "./materiais";
import { skusDaPosicao } from "./sku";

export type Movimentacao = {
  id: string;
  lote_id: string;
  sku: string;
  descricao: string;
  tipo: "entrada" | "reducao";
  quantidade_anterior: number;
  quantidade_atual: number;
  quantidade: number;
  data_movimentacao: string;
  nome_arquivo: string;
  usuario_nome: string;
  created_at: string;
};

const nomeUsuario = () => {
  const { usuario, perfil } = useAuth.getState();
  return perfil?.nome || perfil?.email || usuario?.email || "";
};

const uid = () => useAuth.getState().usuario?.id ?? null;

const hoje = () => new Date().toISOString().slice(0, 10);

const pedacos = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

type Linha = {
  sku: string;
  descricao: string;
  tipo: "entrada" | "reducao";
  anterior: number | null;
  atual: number;
  quantidade: number;
};

/** Calcula entradas e reduções comparando a base anterior com a prévia importada. */
export function compararBases(previa: PreviaImportacao): Linha[] {
  const linhas: Linha[] = [];
  for (const m of previa.novos) {
    const atual = m.estoque ?? 0;
    if (atual > 0)
      linhas.push({ sku: m.sku, descricao: m.descricao, tipo: "entrada", anterior: 0, atual, quantidade: atual });
  }
  for (const { antes, depois } of previa.alterados) {
    const anterior = antes.estoque ?? 0;
    const atual = depois.estoque ?? 0;
    const delta = atual - anterior;
    if (delta === 0) continue;
    linhas.push({
      sku: depois.sku,
      descricao: depois.descricao || antes.descricao,
      tipo: delta > 0 ? "entrada" : "reducao",
      anterior,
      atual,
      quantidade: Math.abs(delta),
    });
  }
  return linhas;
}

/**
 * Guarda um retrato da base importada e grava as movimentações do lote.
 * Nunca apaga histórico: cada importação vira um lote novo.
 */
export async function registrarMovimentacoes(previa: PreviaImportacao, loteImportacaoId?: string): Promise<number> {
  const linhas = compararBases(previa);
  const usuario_nome = nomeUsuario();
  const criado_por = uid();

  const estoques: Record<string, number> = {};
  for (const m of previa.validos) estoques[m.sku] = m.estoque ?? 0;

  await supabase.from("base_snapshots").insert({
    nome_arquivo: previa.nomeArquivo,
    total_skus: previa.validos.length,
    estoques: estoques as never,
    criado_por,
    usuario_nome,
  });

  if (!linhas.length) return 0;

  const lote_id = loteImportacaoId || crypto.randomUUID();
  const data_movimentacao = hoje();
  for (const lote of pedacos(linhas, 500)) {
    const { error } = await supabase.from("movimentacoes").insert(
      lote.map((l) => ({
        lote_id,
        sku: l.sku,
        descricao: l.descricao,
        tipo: l.tipo,
        quantidade_anterior: l.anterior,
        quantidade_atual: l.atual,
        quantidade: l.quantidade,
        data_movimentacao,
        nome_arquivo: previa.nomeArquivo,
        usuario_nome,
        created_by: criado_por,
      })),
    );
    if (error) throw new Error(`Falha ao registrar movimentações: ${error.message}`);
  }
  return linhas.length;
}

/** Últimas movimentações registradas no banco central. */
export async function listarMovimentacoes(limite = 1000, loteId?: string): Promise<Movimentacao[]> {
  let consulta = supabase
    .from("movimentacoes")
    .select(
      "id, lote_id, sku, descricao, tipo, quantidade_anterior, quantidade_atual, quantidade, data_movimentacao, nome_arquivo, usuario_nome, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limite);
  if (loteId) consulta = consulta.eq("lote_id", loteId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    ...r,
    tipo: r.tipo === "reducao" ? "reducao" : "entrada",
    quantidade_anterior: Number(r.quantidade_anterior),
    quantidade_atual: Number(r.quantidade_atual),
    quantidade: Number(r.quantidade),
  })) as Movimentacao[];
}

export type HistoricoBaseGeral = {
  id: string;
  loteId: string | null;
  nome_arquivo: string;
  total_registros: number;
  validos: number;
  novos: number;
  alteracoes: number;
  removidos: number;
  erros: number;
  status: string;
  usuario_nome: string;
  created_at: string;
};

/** Histórico da Base Geral: usa o registro da importação e recupera snapshots antigos. */
export async function listarHistoricoBaseGeral(): Promise<HistoricoBaseGeral[]> {
  const [imports, snapshots] = await Promise.all([
    supabase.from("importacoes").select("id, nome_arquivo, total_registros, validos, novos, alteracoes, removidos, erros, status, usuario_nome, created_at").eq("tipo_base", "base_geral").order("created_at", { ascending: false }).limit(30),
    supabase.from("base_snapshots").select("id, nome_arquivo, total_skus, usuario_nome, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  if (imports.error) throw new Error(`Falha ao carregar histórico de importações: ${imports.error.message}`);
  if (snapshots.error) throw new Error(`Falha ao recuperar snapshots da Base Geral: ${snapshots.error.message}`);

  const registros: HistoricoBaseGeral[] = (imports.data ?? []).map((r) => ({
    ...r,
    loteId: r.id,
  }));
  for (const s of snapshots.data ?? []) {
    const jaRegistrado = registros.some((r) =>
      r.nome_arquivo === s.nome_arquivo && Math.abs(new Date(r.created_at).getTime() - new Date(s.created_at).getTime()) < 120000,
    );
    if (jaRegistrado) continue;
    registros.push({
      id: s.id,
      loteId: null,
      nome_arquivo: s.nome_arquivo,
      total_registros: s.total_skus,
      validos: s.total_skus,
      novos: 0,
      alteracoes: 0,
      removidos: 0,
      erros: 0,
      status: "snapshot",
      usuario_nome: s.usuario_nome,
      created_at: s.created_at,
    });
  }
  return registros.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30);
}

export type ItemFolhaEnderecamento = {
  tipo: "NOVO SKU" | "AUMENTO NO PDV" | "SEM ENDEREÇO";
  sku: string;
  descricao: string;
  anterior: number;
  atual: number;
  quantidade: number;
  enderecoPdv: string;
};

/** Novos SKUs, aumentos no PDV e todos os produtos com estoque sem endereço físico. */
export function itensFolhaEnderecamento(
  movimentacoes: Movimentacao[],
  posicoes: Position[],
  materiais: Material[],
  enderecadosExtras: Iterable<string> = [],
): ItemFolhaEnderecamento[] {
  const enderecosPdv = new Map<string, string[]>();
  const skusEnderecados = new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo)));
  for (const sku of enderecadosExtras) if (sku) skusEnderecados.add(sku);

  for (const p of posicoes) {
    const rua = p.estacao.trim().replace(/^rua\\s*/i, "").toUpperCase();
    if (rua !== "PDV") continue;
    const endereco = `Rack ${p.rack} · Linha ${p.linha} · Coluna ${p.coluna}`;
    for (const sku of skusDaPosicao(p.codigo)) {
      const atuais = enderecosPdv.get(sku) ?? [];
      atuais.push(endereco);
      enderecosPdv.set(sku, atuais);
    }
  }

  const itens = new Map<string, ItemFolhaEnderecamento>();
  for (const mov of movimentacoes) {
    if (mov.tipo !== "entrada" || mov.quantidade_atual <= mov.quantidade_anterior) continue;
    if (mov.quantidade_anterior <= 0 && mov.quantidade_atual > 0) {
      itens.set(mov.sku, {
        tipo: "NOVO SKU",
        sku: mov.sku,
        descricao: mov.descricao,
        anterior: mov.quantidade_anterior,
        atual: mov.quantidade_atual,
        quantidade: mov.quantidade_atual,
        enderecoPdv: enderecosPdv.get(mov.sku)?.join(" / ") ?? "",
      });
      continue;
    }
    const enderecos = enderecosPdv.get(mov.sku);
    if (mov.quantidade_anterior > 0 && enderecos?.length) {
      itens.set(mov.sku, {
        tipo: "AUMENTO NO PDV",
        sku: mov.sku,
        descricao: mov.descricao,
        anterior: mov.quantidade_anterior,
        atual: mov.quantidade_atual,
        quantidade: mov.quantidade_atual - mov.quantidade_anterior,
        enderecoPdv: enderecos.join(" / "),
      });
    }
  }

  // Pendência atual: todo SKU da Base Geral com saldo positivo sem endereço
  // oficial, subposição ou caixa fechada. Não depende de ter movimentação.
  for (const material of materiais) {
    const atual = material.estoque ?? 0;
    if (atual <= 0 || skusEnderecados.has(material.sku) || itens.has(material.sku)) continue;
    itens.set(material.sku, {
      tipo: "SEM ENDEREÇO",
      sku: material.sku,
      descricao: material.descricao,
      anterior: null,
      atual,
      quantidade: atual,
      enderecoPdv: "",
    });
  }

  const ordem: Record<ItemFolhaEnderecamento["tipo"], number> = {
    "NOVO SKU": 0,
    "AUMENTO NO PDV": 1,
    "SEM ENDEREÇO": 2,
  };
  return [...itens.values()].sort((a, b) =>
    ordem[a.tipo] - ordem[b.tipo] || a.sku.localeCompare(b.sku),
  );
}

/** Folha operacional com os itens da última importação e campos para novo endereço. */
export function planilhaEnderecamento(
  itens: ItemFolhaEnderecamento[],
  nomeArquivo: string,
  dataImportacao: string,
): Blob {
  const linhas = [
    ["VD AMS — FOLHA DE ENDEREÇAMENTO"],
    ["BASE GERAL", nomeArquivo, "IMPORTAÇÃO", new Date(dataImportacao).toLocaleString("pt-BR")],
    [],
    ["CLASSIFICAÇÃO", "SKU", "DESCRIÇÃO", "ESTOQUE ANTERIOR", "ESTOQUE ATUAL", "UNIDADES A ENDEREÇAR", "ENDEREÇO PDV", "RUA", "RACK", "LINHA", "COLUNA"],
    ...itens.map((i) => [
      i.tipo,
      i.sku,
      i.descricao,
      i.anterior ?? "—",
      i.atual,
      i.quantidade,
      i.enderecoPdv || "—",
      "",
      "",
      "",
      "",
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws["!cols"] = [
    { wch: 19 }, { wch: 10 }, { wch: 48 }, { wch: 17 }, { wch: 15 },
    { wch: 22 }, { wch: 34 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
  ];
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 10 } }];
  ws["!autofilter"] = { ref: `A4:K${Math.max(4, linhas.length)}` };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Endereçamento");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/**
 * Planilha limpa dos produtos sem Endereçamento Oficial.
 * Rua, Rack, Linha e Coluna saem em branco para preencher à mão.
 */
export function planilhaNaoEnderecados(itens: { sku: string; descricao: string }[]): Blob {
  const linhas = [
    ["SKU", "DESCRIÇÃO", "RUA", "RACK", "LINHA", "COLUNA"],
    ...itens.map((i) => [i.sku, i.descricao, "", "", "", ""]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws["!cols"] = [{ wch: 10 }, { wch: 52 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Não endereçados");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/**
 * Produtos que entraram e ainda precisam de endereço oficial.
 * Exige: entrada positiva registrada, SKU presente na Base Geral atual,
 * estoque atual maior que zero e nenhum endereço oficial.
 * Ter endereço dinâmico não tira o produto da lista.
 */
export function naoEnderecados(
  movimentacoes: Movimentacao[],
  materiais: Material[],
  skusOficiais: Set<string>,
) {
  const estoque = new Map(materiais.map((m) => [m.sku, m.estoque ?? 0]));
  const descricoes = new Map(materiais.map((m) => [m.sku, m.descricao]));
  const encontrados = new Map<string, string>();
  for (const mov of movimentacoes) {
    if (mov.tipo !== "entrada" || mov.quantidade <= 0) continue;
    if (!estoque.has(mov.sku) || (estoque.get(mov.sku) ?? 0) <= 0) continue;
    if (skusOficiais.has(mov.sku)) continue;
    encontrados.set(mov.sku, descricoes.get(mov.sku) || mov.descricao);
  }
  return [...encontrados]
    .map(([sku, descricao]) => ({ sku, descricao }))
    .sort((a, b) => a.sku.localeCompare(b.sku));
}
