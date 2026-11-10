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
  anterior: number;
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
export async function listarMovimentacoes(limite = 1000): Promise<Movimentacao[]> {
  const { data, error } = await supabase
    .from("movimentacoes")
    .select(
      "id, lote_id, sku, descricao, tipo, quantidade_anterior, quantidade_atual, quantidade, data_movimentacao, nome_arquivo, usuario_nome, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    ...r,
    tipo: r.tipo === "reducao" ? "reducao" : "entrada",
    quantidade_anterior: Number(r.quantidade_anterior),
    quantidade_atual: Number(r.quantidade_atual),
    quantidade: Number(r.quantidade),
  })) as Movimentacao[];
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
