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
import { estoqueFisicoBase, type Material, type PreviaImportacao } from "./materiais";
import type { Position } from "./types";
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


/** Recupera o snapshot imediatamente anterior ao período e todos os snapshots dentro dele. */
export type SnapshotBaseGeral = {
  id: string;
  created_at: string;
  estoques: Record<string, number>;
};

export async function listarSnapshotsBaseGeralPeriodo(inicio: string, fim: string): Promise<SnapshotBaseGeral[]> {
  const inicioIso = new Date(`${inicio}T00:00:00`).toISOString();
  const fimIso = new Date(`${fim}T23:59:59.999`).toISOString();
  const tamanhoPagina = 500;
  const normalizar = (registros: { id: string; created_at: string; estoques: unknown }[]) =>
    registros.map((registro) => {
      const valores = registro.estoques && typeof registro.estoques === "object"
        ? Object.entries(registro.estoques as Record<string, unknown>)
        : [];
      const estoques = Object.fromEntries(
        valores.map(([sku, valor]) => [sku, Number(valor)]).filter(([, valor]) => Number.isFinite(valor)),
      );
      return { id: registro.id, created_at: registro.created_at, estoques };
    });

  const { data: anteriores, error: erroAnterior } = await supabase
    .from("base_snapshots")
    .select("id, created_at, estoques")
    .lt("created_at", inicioIso)
    .order("created_at", { ascending: false })
    .limit(1);
  if (erroAnterior) throw new Error(`Falha ao recuperar o snapshot anterior: ${erroAnterior.message}`);

  const periodo: SnapshotBaseGeral[] = [];
  let inicioPagina = 0;
  while (true) {
    const { data, error } = await supabase
      .from("base_snapshots")
      .select("id, created_at, estoques")
      .gte("created_at", inicioIso)
      .lte("created_at", fimIso)
      .order("created_at", { ascending: true })
      .range(inicioPagina, inicioPagina + tamanhoPagina - 1);
    if (error) throw new Error(`Falha ao carregar snapshots da Base Geral: ${error.message}`);
    const pagina = normalizar(data ?? []);
    periodo.push(...pagina);
    if (pagina.length < tamanhoPagina) break;
    inicioPagina += tamanhoPagina;
  }

  return [...normalizar(anteriores ?? []), ...periodo].sort((a, b) => a.created_at.localeCompare(b.created_at));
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
  anterior: number | null;
  atual: number;
  quantidade: number;
  enderecoPdv: string;
};

const normalizarCampo = (valor: string) => valor.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

const campoMaterial = (material: Material, nome: string) => {
  const alvo = normalizarCampo(nome);
  const item = Object.entries(material.extra ?? {}).find(([chave]) => normalizarCampo(chave) === alvo);
  return item?.[1]?.trim() ?? "";
};

const enderecoNaBase = (material: Material) => {
  const estacao = campoMaterial(material, "Estacao");
  const rack = campoMaterial(material, "Rack");
  const linha = campoMaterial(material, "Linha prod alocado");
  const coluna = campoMaterial(material, "Coluna prod alocado");
  if (!estacao || !rack || !linha || !coluna) return null;
  return { estacao, rack, linha, coluna, texto: `${estacao} · ${rack} · Linha ${linha} · Coluna ${coluna}` };
};

/** A quantidade atual sempre vem do Total físico da última Base Geral; movimentos só classificam o item. */
export function itensFolhaEnderecamento(
  movimentacoes: Movimentacao[],
  posicoes: Position[],
  materiais: Material[],
): ItemFolhaEnderecamento[] {
  const listaMateriais = Array.isArray(materiais) ? materiais : [];
  const estoqueAtual = new Map(listaMateriais.map((m) => [m.sku, estoqueFisicoBase(m) ?? 0]));
  const materialPorSku = new Map(listaMateriais.map((m) => [m.sku, m]));
  const enderecosPdv = new Map<string, string[]>();
  const skusEnderecados = new Set(posicoes.flatMap((p) => skusDaPosicao(p.codigo)));

  // Campos legados da Base Geral podem identificar aumento no PDV,
  // mas não substituem uma posição no Mapa de Endereçamento.
  for (const material of listaMateriais) {
    const endereco = enderecoNaBase(material);
    if (!endereco) continue;
    const rua = endereco.estacao.trim().replace(/^rua\s*/i, "").toUpperCase();
    if (rua === "PDV") {
      const atuais = enderecosPdv.get(material.sku) ?? [];
      atuais.push(`${endereco.rack} · Linha ${endereco.linha} · Coluna ${endereco.coluna}`);
      enderecosPdv.set(material.sku, atuais);
    }
  }

  for (const p of posicoes) {
    const rua = p.estacao.trim().replace(/^rua\s*/i, "").toUpperCase();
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
    const atual = estoqueAtual.get(mov.sku) ?? 0;
    if (atual <= 0 || !materialPorSku.has(mov.sku)) continue;
    if (mov.quantidade_anterior <= 0) {
      itens.set(mov.sku, {
        tipo: "NOVO SKU",
        sku: mov.sku,
        descricao: materialPorSku.get(mov.sku)?.descricao || mov.descricao,
        anterior: mov.quantidade_anterior,
        atual,
        quantidade: atual,
        enderecoPdv: enderecosPdv.get(mov.sku)?.join(" / ") ?? "",
      });
      continue;
    }
    const enderecos = enderecosPdv.get(mov.sku);
    if (enderecos?.length) {
      itens.set(mov.sku, {
        tipo: "AUMENTO NO PDV",
        sku: mov.sku,
        descricao: materialPorSku.get(mov.sku)?.descricao || mov.descricao,
        anterior: mov.quantidade_anterior,
        atual,
        quantidade: Math.max(0, atual - mov.quantidade_anterior),
        enderecoPdv: enderecos.join(" / "),
      });
    }
  }

  // Pendências são todos os SKUs com saldo físico positivo sem posição no Mapa oficial.
  for (const material of listaMateriais) {
    const atual = estoqueAtual.get(material.sku) ?? 0;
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

/** Gera uma folha operacional imprimível, no padrão visual da Folha de Reposição. */
export function folhaEnderecamentoHtml(
  itens: ItemFolhaEnderecamento[],
  nomeArquivo: string,
  dataImportacao: string,
): Blob {
  const escapar = (valor: unknown) => String(valor ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
  const categorias: ItemFolhaEnderecamento["tipo"][] = ["NOVO SKU", "AUMENTO NO PDV", "SEM ENDEREÇO"];
  const estilos: Record<ItemFolhaEnderecamento["tipo"], string> = {
    "NOVO SKU": "novo", "AUMENTO NO PDV": "pdv", "SEM ENDEREÇO": "pendente",
  };
  const rotulos: Record<ItemFolhaEnderecamento["tipo"], string> = {
    "NOVO SKU": "Novo SKU", "AUMENTO NO PDV": "Aumento no PDV", "SEM ENDEREÇO": "Não endereçado",
  };
  const secoes = categorias.map((tipo) => {
    const grupo = itens.filter((item) => item.tipo === tipo);
    if (!grupo.length) return "";
    const cards = grupo.map((item) =>
      '<article class="item"><div class="item-topo"><span class="categoria ' + estilos[tipo] + '">' + rotulos[tipo] +
      '</span><span class="sku">SKU ' + escapar(item.sku) + '</span></div><div class="descricao">' +
      escapar(item.descricao || "Descrição não cadastrada") + '</div><div class="detalhes"><span>Estoque atual: <b>' +
      escapar(item.atual) + '</b></span>' +
      (tipo === "AUMENTO NO PDV" ? '<span>Aumento: <b>' + escapar(item.quantidade) + '</b></span>' : '') +
      (item.enderecoPdv ? '<span class="pdv-info">Referência PDV: ' + escapar(item.enderecoPdv) + '</span>' : '') +
      '</div><div class="endereco"><div class="endereco-titulo">Endereço para preenchimento</div><div class="campos">' +
      '<span>Rua <i></i></span><span>Rack <i></i></span><span>Linha <i></i></span><span>Coluna <i></i></span>' +
      '</div><div class="observacao">Observação: <i></i></div></div></article>'
    ).join("");
    return '<section class="grupo"><div class="grupo-titulo ' + estilos[tipo] + '"><h2>' + rotulos[tipo] +
      '</h2><span>' + grupo.length + ' SKU(s)</span></div><div class="lista">' + cards + '</div></section>';
  }).join("");
  const data = new Date();
  const documento = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VD AMS — Folha de Endereçamento</title>' +
  '<style>*{box-sizing:border-box}body{margin:0;padding:28px;color:#172033;background:#fff;font:13px Arial,sans-serif}main{max-width:900px;margin:auto}' +
  '.topo{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:15px;border-bottom:3px solid #1e4f91}.marca{display:flex;align-items:center;gap:11px}' +
  '.icone{display:grid;place-items:center;width:44px;height:44px;border-radius:10px;background:#1e4f91;color:white;font-size:23px;font-weight:bold}.marca strong{display:block;font-size:19px}' +
  '.marca small{display:block;margin-top:3px;color:#64748b;font-size:9px;letter-spacing:2.5px}.titulo{text-align:right}h1{margin:0;font-size:25px}.sub{margin:4px 0 0;color:#64748b;font-size:11px}' +
  '.meta{display:flex;flex-wrap:wrap;gap:10px 22px;margin:15px 0 12px;padding:10px 12px;background:#f1f5f9;border:1px solid #dbe3ed;border-radius:7px;font-size:10px}' +
  '.legenda{display:flex;flex-wrap:wrap;gap:7px 16px;margin:0 0 16px;padding:0 2px}.legenda span{display:flex;align-items:center;gap:6px;font-size:10px;color:#475569}.ponto{width:9px;height:9px;border-radius:3px;display:inline-block}' +
  '.ponto.novo{background:#2563eb}.ponto.pdv{background:#d97706}.ponto.pendente{background:#dc2626}.grupo{margin:0 0 14px}.grupo-titulo{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:5px 5px 0 0;color:#fff}' +
  '.grupo-titulo h2{margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.5px}.grupo-titulo span{font-size:10px}.grupo-titulo.novo{background:#1e4f91}.grupo-titulo.pdv{background:#a85d0a}.grupo-titulo.pendente{background:#a83232}' +
  '.lista{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.item{border:1px solid #cbd5e1;border-left:3px solid #94a3b8;border-radius:4px;padding:6px 7px;break-inside:avoid;page-break-inside:avoid}' +
  '.item:has(.categoria.novo){border-left-color:#2563eb}.item:has(.categoria.pdv){border-left-color:#d97706}.item:has(.categoria.pendente){border-left-color:#dc2626}.item-topo{display:flex;align-items:center;gap:9px;flex-wrap:wrap}' +
  '.categoria{padding:2px 5px;border-radius:3px;font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.3px}.categoria.novo{background:#dbeafe;color:#1e40af}.categoria.pdv{background:#ffedd5;color:#9a3412}.categoria.pendente{background:#fee2e2;color:#991b1b}' +
  '.sku{font-family:monospace;font-size:13px;font-weight:700;letter-spacing:.3px}.descricao{margin-top:2px;font-size:9px;font-weight:600;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.detalhes{display:flex;flex-wrap:wrap;gap:3px 9px;margin-top:3px;color:#64748b;font-size:8px}.detalhes b{color:#334155}.pdv-info{width:100%}' +
  '.endereco{margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1}.endereco-titulo{display:none}.campos{display:grid;grid-template-columns:1.2fr 1.2fr 1fr 1fr;gap:12px}' +
  '.campos span{display:flex;align-items:flex-end;gap:3px;color:#64748b;font-size:8px}.campos i{display:block;height:14px;min-width:8px;flex:1;border-bottom:1px solid #64748b}.observacao{display:none}' +
  '.acoes{display:flex;justify-content:flex-end;margin-bottom:8px}.acoes button{padding:9px 14px;border:0;border-radius:6px;background:#1e4f91;color:white;font-weight:bold;cursor:pointer}.vazio{padding:25px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:7px}' +
  '@media print{body{padding:0;font-size:10px}main{max-width:none}.acoes{display:none}@page{size:A4 portrait;margin:7mm}.meta{margin:9px 0 8px;padding:7px 9px;gap:6px 14px}.legenda{margin-bottom:9px}.grupo{margin-bottom:9px}.grupo-titulo{padding:5px 8px}.item{break-inside:avoid}}@media(max-width:600px){body{padding:14px}.topo{gap:8px}.icone{width:36px;height:36px}.marca strong{font-size:15px}h1{font-size:20px}.meta{gap:8px}.lista{grid-template-columns:1fr}.campos{gap:7px}}</style></head><body><main>' +
  '<div class="acoes"><button onclick="window.print()">Imprimir / Salvar em PDF</button></div><header class="topo"><div class="marca"><span class="icone">▦</span><div><strong>VD AMS</strong><small>GESTÃO DE ENDEREÇAMENTO</small></div></div>' +
  '<div class="titulo"><h1>Folha de Endereçamento</h1><p class="sub">Identificação e registro manual de posições</p></div></header>' +
  '<div class="meta"><span><b>Data:</b> ' + escapar(data.toLocaleDateString("pt-BR")) + '</span><span><b>Base Geral:</b> ' + escapar(nomeArquivo) +
  '</span><span><b>Importação:</b> ' + escapar(new Date(dataImportacao).toLocaleString("pt-BR")) + '</span><span><b>Pendências de endereço:</b> ' + itens.filter((item) => item.tipo === "SEM ENDEREÇO").length +
  '</span><span><b>Ocorrências complementares:</b> ' + itens.filter((item) => item.tipo !== "SEM ENDEREÇO").length +
  '</span><span><b>Colaborador:</b> _______________________</span></div><div class="legenda"><span><i class="ponto novo"></i>Novo SKU</span>' +
  '<span><i class="ponto pdv"></i>Aumento no PDV</span><span><i class="ponto pendente"></i>Não endereçado</span></div>' +
  (secoes || '<div class="vazio">Nenhum SKU para endereçamento nesta importação.</div>') +
  '<footer style="margin-top:18px;padding-top:8px;border-top:1px solid #dbe3ed;text-align:center;color:#64748b;font-size:9px">VD AMS · Folha operacional para preenchimento manual do endereço</footer></main></body></html>';
  return new Blob([documento], { type: "text/html;charset=utf-8" });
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
