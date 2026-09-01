import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type { Alteracao, BaseData, Position, Produto, Versao } from "./types";
import { nomeArquivoExportado, patchWorkbook } from "./xlsx-io";
import { K, baixarOriginal, puxarDaNuvem } from "./cloud";
import { aoMudarFila, enfileirar, enviarFila, iniciarSync } from "./sync";
import { supabase } from "@/integrations/supabase/client";
import { extrairSku, skusDaPosicao, codigoArmazenado, MAX_SKUS_POSICAO } from "./sku";
import { carregarMateriais, type Material } from "./materiais";
import { registrarAuditoria } from "./auditoria";
import { confirmarEstrutura, type PreviaEstrutura } from "./estrutura";
import { apagarFonte, carregarFontes, fontesEmMemoria, type FonteId, type Fontes } from "./fontes";
import {
  carregarClassificacoes,
  carregarMarcas,
  classificarComIA,
  classificarPendentes,
  type Classificacao,
  type Marca,
} from "./marcas";

const K_BASE = K.BASE;
const K_ALT = K.ALT;
const K_VER = K.VER;
const K_FILE = K.ORIGINAL;
const K_CFG = K.CFG;

export type Config = {
  /** aceita códigos que não existem na base */
  permitirCodigosNovos: boolean;
  /** rótulo do indicador principal */
  rotuloIndicador: string;
};

const configPadrao: Config = { permitirCodigosNovos: false, rotuloIndicador: "Posições ocupadas" };

/**
 * NÃO EXISTE ESTRUTURA FIXA NO CÓDIGO.
 * Ruas, racks, linhas, colunas e posições vêm exclusivamente da planilha de
 * endereçamento confirmada (banco central) — o cache local é só cache.
 */


/** Resultado de uma bipagem: aceito, negado ou aceito com atenção (duplicidade). */
export type ResultadoBipagem = {
  ok: boolean;
  /** true quando o SKU já estava endereçado (realocação confirmada) */
  atencao?: boolean;
  /**
   * true quando o SKU JÁ POSSUI endereço: nada foi alterado e o operador
   * precisa confirmar a realocação.
   */
  duplicado?: boolean;
  sku?: string;
  de?: string | null;
  para?: string | null;
  msg?: string;
};

export type OpcoesBipagem = { confirmarRealocacao?: boolean };

export type Rack = {
  key: string;
  rack: number;
  estacao: string;
  linhas: string[];
  colunas: string[];
  posicoes: Position[];
};

type State = {
  pronto: boolean;
  base: BaseData | null;
  posicoes: Position[];
  produtos: Produto[];
  alteracoes: Alteracao[];
  versoes: Versao[];
  config: Config;
  posSelecionada: string | null;
  /** estado da sincronização com o banco central */
  sincronizando: boolean;
  pendentes: number;
  ultimaSync: string | null;
  /** Base Geral de Materiais (SKU, descrição, estoque) */
  materiais: Material[];
  /** marcas configuráveis e classificação por SKU (camada adicional) */
  marcas: Marca[];
  selos: Record<string, Classificacao>;
  classificando: boolean;
  recarregarMateriais: () => Promise<void>;
  carregar: () => Promise<void>;
  /** aplica uma nova estrutura já pré-visualizada e confirmada pelo usuário */
  aplicarEstrutura: (previa: PreviaEstrutura, onPasso?: (t: string) => void) => Promise<void>;
  setSelecionada: (id: string | null) => void;
  definirCodigo: (posId: string, codigo: string, opcoes?: OpcoesBipagem) => ResultadoBipagem;
  limparPosicao: (posId: string) => void;
  limparRack: (rack: number) => void;
  desfazer: () => void;
  exportar: () => Promise<{ nome: string; url: string } | null>;
  setConfig: (c: Partial<Config>) => void;
  /** puxa o estado do banco central e atualiza o cache local */
  sincronizarDaNuvem: () => Promise<void>;
  /** estado das 3 fontes de planilha (Base Geral, Endereçamento, Porta-Palete) */
  fontes: Fontes;
  recarregarFontes: () => Promise<void>;
  /** apaga os dados de uma planilha — eles não voltam sozinhos */
  apagarPlanilha: (id: FonteId) => Promise<void>;
  /** classificação de marcas em segundo plano (nunca bloqueia a operação) */
  sincronizarMarcas: (opcoes?: { usarIA?: boolean }) => Promise<void>;
};

const persistir = async (s: Pick<State, "base" | "posicoes" | "produtos" | "alteracoes" | "versoes" | "config">) => {
  await Promise.all([
    idbSet(K_BASE, { base: s.base, posicoes: s.posicoes, produtos: s.produtos }),
    idbSet(K_ALT, s.alteracoes),
    idbSet(K_VER, s.versoes),
    idbSet(K_CFG, s.config),
  ]);
};

const agora = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Envia à fila de sincronização apenas as posições cujo código mudou. */
const enfileirarMudancas = (antes: Position[], depois: Position[]) => {
  const anterior = new Map(antes.map((p) => [p.id, p.codigo]));
  enfileirar(depois.filter((p) => anterior.get(p.id) !== p.codigo));
};


/** Assina as mudanças do banco para manter os dispositivos em sincronia. */
let canalAtivo = false;
function assinarRealtime(aoMudar: () => void) {
  if (canalAtivo || typeof window === "undefined") return;
  canalAtivo = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  supabase
    .channel("posicoes-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "posicoes" }, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(aoMudar, 800); // agrupa rajadas de bipagem
    })
    .subscribe();
}



export const useApp = create<State>((set, get) => ({
  pronto: false,
  base: null,
  posicoes: [],
  produtos: [],
  alteracoes: [],
  versoes: [],
  config: configPadrao,
  posSelecionada: null,
  sincronizando: false,
  pendentes: 0,
  ultimaSync: null,
  materiais: [],
  fontes: fontesEmMemoria(),
  marcas: [],
  selos: {},
  classificando: false,

  recarregarMateriais: async () => {
    const materiais = await carregarMateriais();
    // A Base Geral de Produtos é a origem dos SKUs/descrições — não repetimos
    // o download da tabela de produtos na sincronização do mapa.
    const porSku = new Map(get().posicoes.filter((p) => p.codigo).map((p) => [p.codigo!, p.id]));
    const produtos: Produto[] = materiais.map((m) => ({
      codigo: m.sku,
      descricao: m.descricao,
      posicaoId: porSku.get(m.sku) ?? null,
    }));
    set(produtos.length ? { materiais, produtos } : { materiais });
  },

  recarregarFontes: async () => {
    set({ fontes: await carregarFontes() });
  },

  apagarPlanilha: async (id) => {
    await apagarFonte(id);
    const s = get();
    if (id === "enderecamento") {
      const state = {
        base: null,
        posicoes: [] as Position[],
        produtos: [] as Produto[],
        alteracoes: [] as Alteracao[],
        versoes: s.versoes,
        config: s.config,
      };
      set({ ...state, posSelecionada: null });
      await persistir(state);
    }
    if (id === "base_geral") set({ materiais: [], produtos: [], selos: {} });
    set({ fontes: fontesEmMemoria() });
  },

  carregar: async () => {
    // 0. as fontes mandam: planilha apagada limpa o cache deste aparelho
    const fontes = await carregarFontes();
    set({ fontes });

    // 1. cache local primeiro — o app abre instantaneamente e funciona offline
    const saved = await idbGet<{ base: BaseData | null; posicoes: Position[]; produtos: Produto[] }>(K_BASE);
    const alteracoes = (await idbGet<Alteracao[]>(K_ALT)) ?? [];
    const versoes = (await idbGet<Versao[]>(K_VER)) ?? [];
    const config = { ...configPadrao, ...((await idbGet<Config>(K_CFG)) ?? {}) };
    set({
      pronto: true,
      base: saved?.base ?? null,
      posicoes: saved?.posicoes ?? [],
      produtos: saved?.produtos ?? [],
      alteracoes,
      versoes,
      config,
    });

    // 2. fila offline + banco central (fonte oficial da estrutura)
    iniciarSync();
    aoMudarFila((n) => set({ pendentes: n }));
    void get().recarregarMateriais().then(() => get().sincronizarMarcas());
    // O banco central é sempre consultado: qualquer dispositivo autorizado
    // recebe a mesma estrutura, mesmo sem nunca ter importado nada localmente.
    await enviarFila();
    await get().sincronizarDaNuvem();
    assinarRealtime(() => void get().sincronizarDaNuvem());
  },


  sincronizarDaNuvem: async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    set({ sincronizando: true });
    try {
      const remoto = await puxarDaNuvem();
      const s = get();
      // sem estrutura ativa o mapa fica vazio — nunca reaproveita dado antigo
      const base: BaseData | null = remoto.base
        ? {
            ...(s.base ?? { posicoes: [], produtos: [], importadoEm: new Date().toISOString() }),
            ...remoto.base,
          }
        : remoto.posicoes.length
          ? s.base
          : null;
      set({ base, posicoes: remoto.posicoes, ultimaSync: new Date().toISOString() });
      await idbSet(K_BASE, { base, posicoes: remoto.posicoes, produtos: get().produtos });
      if (!(await idbGet<ArrayBuffer>(K_FILE))) await baixarOriginal();
    } catch {
      // offline ou banco indisponível: segue com o cache local, sem perder nada
    } finally {
      set({ sincronizando: false });
    }
  },

  aplicarEstrutura: async (previa, onPasso) => {
    await confirmarEstrutura(previa, onPasso);
    const s = get();
    const state = {
      base: previa.base,
      posicoes: previa.posicoes,
      produtos: s.produtos,
      alteracoes: [] as Alteracao[],
      versoes: s.versoes,
      config: s.config,
    };
    set({ ...state, ultimaSync: new Date().toISOString() });
    await persistir(state);
    // o mapa, a pesquisa e os indicadores passam a usar a estrutura nova
    await get().recarregarMateriais();
  },

  sincronizarMarcas: async (opcoes) => {
    if (get().classificando) return;
    set({ classificando: true });
    try {
      const marcas = await carregarMarcas();
      const atuais = await carregarClassificacoes();
      set({ marcas, selos: Object.fromEntries(atuais.map((c) => [c.sku, c])) });
      const { atualizadas, semMarca } = await classificarPendentes(get().materiais, marcas, atuais);
      const aplicar = (lista: Classificacao[]) =>
        set((st) => ({ selos: { ...st.selos, ...Object.fromEntries(lista.map((c) => [c.sku, c])) } }));
      if (atualizadas.length) aplicar(atualizadas);
      // IA é opcional e sempre em segundo plano
      if (opcoes?.usarIA && semMarca.length) {
        try {
          aplicar(await classificarComIA(semMarca, marcas));
        } catch {
          // sem internet/IA: os produtos continuam com [?] na fila de classificação
        }
      }
    } catch {
      // classificação nunca interrompe a operação
    } finally {
      set({ classificando: false });
    }
  },

  setSelecionada: (id) => set({ posSelecionada: id }),

  definirCodigo: (posId, entrada, opcoes) => {
    const s = get();
    // o leitor pode enviar o código completo: guardamos apenas o SKU de 5 dígitos
    const codigo = extrairSku(entrada);
    if (!codigo) return { ok: false, msg: "Código inválido." };
    const existe =
      s.produtos.some((p) => p.codigo === codigo) || s.materiais.some((m) => m.sku === codigo);

    if (!existe && !s.config.permitirCodigosNovos)
      return { ok: false, msg: "Código não encontrado na base." };

    // Uma posição aceita até 2 SKUs ("12345;67890"). O ";" é só separador.
    const anterior =
      s.posicoes.find((p) => p.id !== posId && skusDaPosicao(p.codigo).includes(codigo)) ?? null;
    const destinoAtual = s.posicoes.find((p) => p.id === posId);
    const skusDestino = skusDaPosicao(destinoAtual?.codigo);
    if (skusDestino.includes(codigo))
      return { ok: false, sku: codigo, msg: "Este SKU já está nesta posição." };
    if (skusDestino.length >= MAX_SKUS_POSICAO)
      return { ok: false, sku: codigo, msg: "Posição já possui 2 códigos." };


    // DUPLICIDADE: o SKU já possui endereço. Nada é alterado até a confirmação.
    if (anterior && !opcoes?.confirmarRealocacao)
      return {
        ok: false,
        duplicado: true,
        sku: codigo,
        de: enderecoCompleto(anterior),
        para: destinoAtual ? enderecoCompleto(destinoAtual) : posId,
        msg: "Produto já endereçado.",
      };


    const novasPos = s.posicoes.map((p) => {
      if (p.id === posId) return { ...p, codigo };
      if (anterior && p.id === anterior.id) return { ...p, codigo: null };
      return p;
    });
    const novasAlt: Alteracao[] = [...s.alteracoes];
    // se a posição de destino estava ocupada por outro código, ele fica sem endereço
    if (destinoAtual?.codigo && destinoAtual.codigo !== codigo)
      novasAlt.push({ id: uid(), codigo: destinoAtual.codigo, de: posId, para: null, dataHora: agora() });
    novasAlt.push({ id: uid(), codigo, de: anterior?.id ?? null, para: posId, dataHora: agora() });

    const produtos = existe
      ? s.produtos.map((p) => (p.codigo === codigo ? { ...p, posicaoId: posId } : p))
      : [...s.produtos, { codigo, descricao: "", posicaoId: posId }];

    const next = { ...s, posicoes: novasPos, alteracoes: novasAlt, produtos };
    set({ posicoes: novasPos, alteracoes: novasAlt, produtos });
    void persistir(next);
    enfileirarMudancas(s.posicoes, novasPos);
    const destinoNovo = novasPos.find((p) => p.id === posId);
    registrarAuditoria({
      tipo: "enderecamento",
      acao: anterior ? "REALOCAÇÃO CONFIRMADA" : "Endereçamento",
      sku: codigo,
      de: anterior ? enderecoCompleto(anterior) : null,
      para: destinoNovo ? enderecoCompleto(destinoNovo) : posId,
    });
    if (destinoAtual?.codigo && destinoAtual.codigo !== codigo)
      registrarAuditoria({
        tipo: "remocao",
        acao: "SKU deslocado da posição",
        sku: destinoAtual.codigo,
        de: enderecoCompleto(destinoAtual),
        para: null,
      });
    // duplicidade: o SKU já estava endereçado -> realocação (com aviso de atenção)
    if (anterior)
      return {
        ok: true,
        atencao: true,
        sku: codigo,
        de: enderecoCompleto(anterior),
        para: destinoNovo ? enderecoCompleto(destinoNovo) : posId,
        msg: "SKU já endereçado — realocado.",
      };
    return { ok: true, sku: codigo };

  },

  limparPosicao: (posId) => {
    const s = get();
    const pos = s.posicoes.find((p) => p.id === posId);
    if (!pos?.codigo) return;
    const posicoes = s.posicoes.map((p) => (p.id === posId ? { ...p, codigo: null } : p));
    const alteracoes = [
      ...s.alteracoes,
      { id: uid(), codigo: pos.codigo, de: posId, para: null, dataHora: agora() },
    ];
    set({ posicoes, alteracoes });
    void persistir({ ...s, posicoes, alteracoes });
    enfileirarMudancas(s.posicoes, posicoes);
    registrarAuditoria({
      tipo: "remocao",
      acao: "Posição liberada",
      sku: pos.codigo,
      de: enderecoCompleto(pos),
      para: null,
    });
  },

  limparRack: (rack) => {
    const s = get();
    const alvos = s.posicoes.filter((p) => p.rack === rack && p.codigo);
    if (!alvos.length) return;
    const posicoes = s.posicoes.map((p) => (p.rack === rack ? { ...p, codigo: null } : p));
    const alteracoes = [
      ...s.alteracoes,
      ...alvos.map((p) => ({ id: uid(), codigo: p.codigo!, de: p.id, para: null, dataHora: agora() })),
    ];
    set({ posicoes, alteracoes });
    void persistir({ ...s, posicoes, alteracoes });
    enfileirarMudancas(s.posicoes, posicoes);
    for (const p of alvos)
      registrarAuditoria({
        tipo: "remocao",
        acao: `Rack ${rack} limpo`,
        sku: p.codigo,
        de: enderecoCompleto(p),
        para: null,
      });
  },

  desfazer: () => {
    const s = get();
    const ultima = s.alteracoes[s.alteracoes.length - 1];
    if (!ultima) return;
    const posicoes = s.posicoes.map((p) => {
      if (ultima.para && p.id === ultima.para && p.codigo === ultima.codigo) return { ...p, codigo: null };
      if (ultima.de && p.id === ultima.de) return { ...p, codigo: ultima.codigo };
      return p;
    });
    const alteracoes = s.alteracoes.slice(0, -1);
    set({ posicoes, alteracoes });
    void persistir({ ...s, posicoes, alteracoes });
    enfileirarMudancas(s.posicoes, posicoes);
    const de = posicoes.find((p) => p.id === ultima.para) ?? null;
    const para = posicoes.find((p) => p.id === ultima.de) ?? null;
    // A auditoria nunca é apagada: o desfazer gera um novo registro de REVERSÃO.
    registrarAuditoria({
      tipo: "reversao",
      acao: "Reversão de alteração",
      sku: ultima.codigo,
      de: de ? enderecoCompleto(de) : null,
      para: para ? enderecoCompleto(para) : null,
    });
  },


  exportar: async () => {
    const s = get();
    if (!s.base) return null;
    // usa o arquivo local; se este dispositivo não tiver, busca o original na nuvem
    const buf = (await idbGet<ArrayBuffer>(K_FILE)) ?? (await baixarOriginal());
    if (!buf) return null;

    const changes = s.posicoes
      .filter((p) => p.sheetRow > 0)
      .map((p) => ({ sheetRow: p.sheetRow, codigo: p.codigo }));
    const blob = await patchWorkbook(buf, s.base.sheetName, s.base.codigoColLetter, changes);
    const nome = nomeArquivoExportado(s.base.nomeArquivoOriginal);
    const versao: Versao = {
      id: uid(),
      numero: s.versoes.length + 1,
      dataHora: agora(),
      nomeArquivo: nome,
      quantidadeAlteracoes: s.alteracoes.length,
      alteracoes: s.alteracoes,
    };
    const versoes = [versao, ...s.versoes];
    set({ versoes, alteracoes: [] });
    await persistir({ ...s, versoes, alteracoes: [] });
    return { nome, url: URL.createObjectURL(blob) };
  },

  setConfig: (c) => {
    const s = get();
    const config = { ...s.config, ...c };
    set({ config });
    void persistir({ ...s, config });
  },
}));

export function agruparRacks(posicoes: Position[]): Rack[] {
  const map = new Map<string, Position[]>();
  for (const p of posicoes) {
    const key = `${p.estacao}||${p.rack}`;
    const arr = map.get(key) ?? [];
    arr.push(p);
    map.set(key, arr);
  }
  const ordenar = (a: string, b: string) => {
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  };
  return [...map.entries()]
    .map(([key, ps]) => ({
      key,
      rack: ps[0]!.rack,
      estacao: ps[0]!.estacao,
      linhas: [...new Set(ps.map((p) => p.linha))].sort(ordenar),
      colunas: [...new Set(ps.map((p) => p.coluna))].sort(ordenar),
      posicoes: ps,
    }))
    .sort((a, b) => a.estacao.localeCompare(b.estacao) || a.rack - b.rack);
}

/** ordem de navegação: linha 1 A→C, linha 2 A→C ... depois próximo rack */
export function ordemNavegacao(racks: Rack[]): string[] {
  const ids: string[] = [];
  for (const r of racks)
    for (const l of r.linhas)
      for (const c of r.colunas) {
        const p = r.posicoes.find((x) => x.linha === l && x.coluna === c);
        if (p) ids.push(p.id);
      }
  return ids;
}

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Endereço sempre na ordem RUA → RACK → LINHA → COLUNA. */
export function enderecoCompleto(p: Position): string {
  const rua = p.estacao ? p.estacao.replace(/^(rua)\s*/i, "Rua ") : "Rua —";
  return `${rua} — Rack ${p.rack} — Linha ${p.linha} — Coluna ${p.coluna}`;
}

/** Primeira posição sem código de um rack, seguindo a ordem de navegação. */
export function primeiraPosicaoLivre(rack: Rack): string | null {
  for (const l of rack.linhas)
    for (const c of rack.colunas) {
      const p = rack.posicoes.find((x) => x.linha === l && x.coluna === c);
      if (p && !p.codigo) return p.id;
    }
  return rack.posicoes[0]?.id ?? null;
}

/**
 * QR do rack: texto simples "RUA-RACK" (ex.: "RUA 1-05", "Rua 2 - 12").
 * Retorna o rack correspondente, quando existir.
 */
export function acharRackPorQr(texto: string, racks: Rack[]): Rack | null {
  const nums = (texto.match(/\d+/g) ?? []).map(Number);
  if (nums.length < 2) return null;
  const [rua, rack] = nums;
  return (
    racks.find((r) => r.rack === rack && Number(r.estacao.match(/\d+/)?.[0] ?? -1) === rua) ??
    racks.find((r) => r.rack === rack) ??
    null
  );
}

export type ResultadoPesquisa = {
  codigo: string;
  descricao: string;
  estoque: number | null;
  posicao: Position | null;
  /** o SKU existe na Base Geral de Materiais */
  naBaseGeral: boolean;
};

/**
 * Pesquisa combinada: Base Geral de Materiais + base de endereçamento.
 * Busca flexível por SKU, descrição (parcial), rua, rack ou endereço.
 */
export function pesquisar(
  termo: string,
  produtos: Produto[],
  posicoes: Position[],
  materiais: Material[] = [],
): ResultadoPesquisa[] {
  const porCodigo = new Map(posicoes.filter((p) => p.codigo).map((p) => [p.codigo!, p]));
  const mapa = new Map<string, ResultadoPesquisa>();

  for (const m of materiais)
    mapa.set(m.sku, {
      codigo: m.sku,
      descricao: m.descricao,
      estoque: m.estoque,
      posicao: porCodigo.get(m.sku) ?? null,
      naBaseGeral: true,
    });

  for (const p of produtos) {
    const atual = mapa.get(p.codigo);
    if (atual) {
      if (!atual.descricao && p.descricao) atual.descricao = p.descricao;
      continue;
    }
    mapa.set(p.codigo, {
      codigo: p.codigo,
      descricao: p.descricao,
      estoque: null,
      posicao: porCodigo.get(p.codigo) ?? null,
      naBaseGeral: false,
    });
  }

  const lista = [...mapa.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const t = normalizar(termo);
  if (!t) return lista;
  const tokens = t.split(/\s+/);
  return lista.filter((r) => {
    const alvo = normalizar(
      `${r.codigo} ${r.descricao} ${r.posicao ? enderecoCompleto(r.posicao) + " " + r.posicao.label : "sem endereco"}`,
    );
    return tokens.every((tk) => alvo.includes(tk));
  });
}

