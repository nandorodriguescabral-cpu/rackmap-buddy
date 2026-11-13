import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type { Alteracao, BaseData, Position, Produto, StatusFisico, Versao } from "./types";
import { nomeArquivoExportado, patchWorkbook } from "./xlsx-io";
import { K, baixarOriginal, puxarDaNuvem } from "./cloud";
import { aoMudarFila, enfileirar, enfileirarPersistente, enviarFila, iniciarSync, posicoesPendentes } from "./sync";
import { supabase } from "@/integrations/supabase/client";
import { extrairSku, skusDaPosicao, codigoArmazenado, rotuloCodigos } from "./sku";
import { carregarMateriais, type Material } from "./materiais";
import { registrarAuditoria } from "./auditoria";
import { confirmarEstrutura, type PreviaEstrutura } from "./estrutura";
import { apagarFonte, carregarFontes, fontesEmMemoria, type FonteId, type Fontes } from "./fontes";
import { prepararLote } from "./enderecamento-massa";

const K_BASE = K.BASE;
const K_ALT = K.ALT;
const K_VER = K.VER;
const K_FILE = K.ORIGINAL;
const K_CFG = K.CFG;

// Impede que uma consulta antiga de materiais sobrescreva uma atualização mais recente.
let requisicaoMateriaisAtiva = 0;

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
  /** true enquanto a Base Geral está sendo carregada (para skeletons) */
  carregandoMateriais: boolean;
  recarregarMateriais: () => Promise<void>;
  carregar: () => Promise<void>;
  /** aplica uma nova estrutura já pré-visualizada e confirmada pelo usuário */
  aplicarEstrutura: (previa: PreviaEstrutura, onPasso?: (t: string) => void) => Promise<void>;
  setSelecionada: (id: string | null) => void;
  definirCodigo: (posId: string, codigo: string, opcoes?: OpcoesBipagem) => ResultadoBipagem;
  enderecarEmMassa: (posId: string, texto: string) => Promise<{ ok: boolean; quantidade: number; msg?: string }>;
  limparPosicao: (posId: string) => void;
  /** capacidade física da posição oficial (não altera SKU nem endereço) */
  definirStatusPosicao: (posId: string, status: StatusFisico) => void;
  limparRack: (rack: number, estacao?: string) => void;
  desfazer: () => void;
  /**
   * Move um SKU de um endereço para outro (relocação / reversão de histórico).
   * Devolve false quando o destino não aceita mais códigos.
   */
  moverSku: (sku: string, deId: string | null, paraId: string | null, acao?: string) => boolean;
  /** Correção pontual: troca um SKU já gravado na posição por outro (edição de caracteres). */
  substituirSku: (posId: string, antigo: string, novo: string) => ResultadoBipagem;
  exportar: () => Promise<{ nome: string; url: string } | null>;
  setConfig: (c: Partial<Config>) => void;
  /** puxa o estado do banco central e atualiza o cache local */
  sincronizarDaNuvem: () => Promise<void>;
  /** estado das 3 fontes de planilha (Base Geral, Endereçamento, Porta-Palete) */
  fontes: Fontes;
  recarregarFontes: () => Promise<void>;
  /** apaga os dados de uma planilha — eles não voltam sozinhos */
  apagarPlanilha: (id: FonteId) => Promise<void>;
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
  const anterior = new Map(antes.map((p) => [p.id, `${p.codigo ?? ""}|${p.status ?? "livre"}`]));
  enfileirar(depois.filter((p) => anterior.get(p.id) !== `${p.codigo ?? ""}|${p.status ?? "livre"}`));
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
  carregandoMateriais: true,
  fontes: fontesEmMemoria(),

  recarregarMateriais: async () => {
    const requisicao = ++requisicaoMateriaisAtiva;
    set({ carregandoMateriais: true });
    const publicar = (materiais: Material[], cache = false) => {
      // Uma resposta/cache de uma chamada anterior nunca pode sobrescrever a mais recente.
      if (requisicao !== requisicaoMateriaisAtiva) return;
      // A Base Geral de Produtos é a origem dos SKUs e descrições.
      const porSku = new Map(get().posicoes.flatMap((p) => skusDaPosicao(p.codigo).map((sku) => [sku, p.id] as const)));
      const produtos: Produto[] = materiais.map((m) => ({
        codigo: m.sku,
        descricao: m.descricao,
        posicaoId: porSku.get(m.sku) ?? null,
      }));
      set({
        materiais,
        ...(produtos.length ? { produtos } : {}),
        ...(cache && materiais.length ? { carregandoMateriais: false } : {}),
      });
    };
    try {
      const materiais = await carregarMateriais((cache) => publicar(cache, true));
      publicar(materiais);
    } finally {
      if (requisicao === requisicaoMateriaisAtiva) set({ carregandoMateriais: false });
    }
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
    if (id === "base_geral") set({ materiais: [], produtos: [] });
    set({ fontes: fontesEmMemoria() });
  },

  carregar: async () => {
    if (get().pronto) return;

    // A consulta das fontes vem primeiro por segurança: uma planilha desativada
    // nunca pode reaparecer a partir de um cache antigo deste dispositivo.
    const fontes = await carregarFontes();
    set({ fontes });

    // Recupera o estado local em paralelo e libera a interface sem aguardar
    // envio da fila, sincronização da estrutura ou download da planilha original.
    const [saved, alteracoesSalvas, versoesSalvas, configSalva] = await Promise.all([
      idbGet<{ base: BaseData | null; posicoes: Position[]; produtos: Produto[] }>(K_BASE),
      idbGet<Alteracao[]>(K_ALT),
      idbGet<Versao[]>(K_VER),
      idbGet<Config>(K_CFG),
    ]);
    const alteracoes = alteracoesSalvas ?? [];
    const versoes = versoesSalvas ?? [];
    const config = { ...configPadrao, ...(configSalva ?? {}) };
    set({
      pronto: true,
      base: saved?.base ?? null,
      posicoes: saved?.posicoes ?? [],
      produtos: saved?.produtos ?? [],
      alteracoes,
      versoes,
      config,
    });

    iniciarSync();
    aoMudarFila((n) => set({ pendentes: n }));
    void get().recarregarMateriais();

    // Operações de rede são executadas em segundo plano, sem segurar a Pesquisa.
    void (async () => {
      try {
        // Uma falha ao enviar a fila não deve impedir a tentativa de atualização.
        try {
          await enviarFila();
        } catch {
          // A fila permanece persistida para uma nova tentativa.
        }
        await get().sincronizarDaNuvem();
      } finally {
        assinarRealtime(() => void get().sincronizarDaNuvem());
      }
    })();
  },


  sincronizarDaNuvem: async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    set({ sincronizando: true });
    try {
      const remoto = await puxarDaNuvem();
      // alterações deste aparelho ainda na fila vencem a cópia do banco:
      // sem isso um envio em andamento (ex.: durante a exportação) fazia o
      // mapa voltar a um estado antigo e os códigos "sumiam" (ex.: PDV).
      const pend = new Map((await posicoesPendentes()).map((p) => [p.id, p]));
      const posicoesRemotas = remoto.posicoes.map((p) => pend.get(p.id) ?? p);
      const idsRemotos = new Set(remoto.posicoes.map((p) => p.id));
      for (const p of pend.values()) if (!idsRemotos.has(p.id)) posicoesRemotas.push(p);
      const s = get();
      // sem estrutura ativa o mapa fica vazio — nunca reaproveita dado antigo
      const base: BaseData | null = remoto.base
        ? {
            ...(s.base ?? { posicoes: [], produtos: [], importadoEm: new Date().toISOString() }),
            ...remoto.base,
          }
        : posicoesRemotas.length
          ? s.base
          : null;
      set({ base, posicoes: posicoesRemotas, ultimaSync: new Date().toISOString() });
      await idbSet(K_BASE, { base, posicoes: posicoesRemotas, produtos: get().produtos });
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


  setSelecionada: (id) => set({ posSelecionada: id }),

  enderecarEmMassa: async (posId, texto) => {
    const s = get();
    const lote = prepararLote(texto, posId, s.posicoes, [...s.produtos.map((p) => p.codigo), ...s.materiais.map((m) => m.sku)]);
    if (!lote.destinoExiste) return { ok: false, quantidade: 0, msg: "Posição inexistente." };
    if (lote.invalidos.length || !lote.validos.length) return { ok: false, quantidade: 0, msg: "Corrija os códigos inválidos antes de salvar." };
    if (lote.conflitos.length) return { ok: false, quantidade: 0, msg: "Existem códigos em outras posições. Nenhum endereço foi alterado." };
    if (lote.naoEncontrados.length && !s.config.permitirCodigosNovos) return { ok: false, quantidade: 0, msg: "Há códigos não encontrados no cadastro. Nenhum endereço foi alterado." };
    if (!lote.novos.length) return { ok: false, quantidade: 0, msg: "Todos os códigos já estão nesta posição." };
    const posicoes = s.posicoes.map((p) => p.id === posId ? { ...p, codigo: lote.codigo } : p);
    const destino = posicoes.find((p) => p.id === posId);
    if (!destino) return { ok: false, quantidade: 0, msg: "Posição inexistente." };
    if (!destino.codigo && destino.status === "cheia")
      return { ok: false, quantidade: 0, msg: "Esta posição está marcada como CHEIA e não pode receber produtos." };
    const alteracoes = [...s.alteracoes, ...lote.novos.map((codigo) => ({ id: uid(), codigo, de: null, para: posId, dataHora: agora() }))];
    const produtos = s.produtos.map((p) => lote.validos.includes(p.codigo) ? { ...p, posicaoId: posId } : p);
    for (const sku of lote.novos) if (!produtos.some((p) => p.codigo === sku)) produtos.push({ codigo: sku, descricao: s.materiais.find((m) => m.sku === sku)?.descricao ?? "", posicaoId: posId });
    // Um único valor final na fila: nunca salvar os códigos um por um.
    // A fila durável precede a publicação na interface.
    await enfileirarPersistente([destino], false);
    set({ posicoes, alteracoes, produtos });
    await persistir({ ...get(), posicoes, alteracoes, produtos });
    void enviarFila();
    for (const sku of lote.novos) registrarAuditoria({ tipo: "enderecamento", acao: "Endereçamento em massa", sku, de: null, para: enderecoCompleto(destino) });
    return { ok: true, quantidade: lote.novos.length };
  },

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
    if (!destinoAtual) return { ok: false, msg: "Posição inexistente." };
    if (!destinoAtual.codigo && destinoAtual.status === "cheia")
      return { ok: false, sku: codigo, msg: "Esta posição está marcada como CHEIA e não pode receber produtos." };
    const skusDestino = skusDaPosicao(destinoAtual.codigo);
    if (skusDestino.includes(codigo))
      return { ok: false, sku: codigo, msg: "Este SKU já está nesta posição." };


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


    // o novo SKU é ACRESCENTADO à posição (nunca substitui o que já existe)
    const novoValor = codigoArmazenado([...skusDestino, codigo]);
    const novasPos = s.posicoes.map((p) => {
      if (p.id === posId) return { ...p, codigo: novoValor };
      if (anterior && p.id === anterior.id)
        return {
          ...p,
          codigo: codigoArmazenado(skusDaPosicao(p.codigo).filter((x) => x !== codigo)),
        };
      return p;
    });
    const novasAlt: Alteracao[] = [...s.alteracoes];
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

  /**
   * Capacidade física: LIVRE / CHEIA (bloqueada). Não toca em SKU, descrição,
   * endereço oficial nem Base Geral — é apenas informação operacional.
   */
  definirStatusPosicao: (posId, status) => {
    const s = get();
    const pos = s.posicoes.find((p) => p.id === posId);
    if (!pos || (pos.status ?? "livre") === status) return;
    const posicoes = s.posicoes.map((p) => (p.id === posId ? { ...p, status } : p));
    set({ posicoes });
    void persistir({ ...s, posicoes });
    enfileirarMudancas(s.posicoes, posicoes);
    registrarAuditoria({
      tipo: "administracao",
      acao: status === "cheia" ? "POSIÇÃO MARCADA COMO CHEIA" : "POSIÇÃO LIBERADA (capacidade)",
      sku: pos.codigo,
      de: pos.status ?? "livre",
      para: status,
      detalhes: { endereco: enderecoCompleto(pos) },
    });
  },

  limparRack: (rack, estacao) => {
    const s = get();
    const doRack = (p: { rack: number; estacao: string }) =>
      p.rack === rack && (estacao === undefined || p.estacao === estacao);
    const alvos = s.posicoes.filter((p) => doRack(p) && p.codigo);
    if (!alvos.length) return;
    const posicoes = s.posicoes.map((p) => (doRack(p) ? { ...p, codigo: null } : p));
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

  /**
   * Relocação / reversão: tira o SKU do endereço antigo e coloca no novo.
   * Gera SEMPRE um novo registro de auditoria — nada é apagado.
   */
  moverSku: (sku, deId, paraId, acao) => {
    const s = get();
    const origem = deId ? s.posicoes.find((p) => p.id === deId) : null;
    const destino = paraId ? s.posicoes.find((p) => p.id === paraId) : null;
    if ((deId && !origem) || (paraId && !destino)) return false;
    if (origem && !skusDaPosicao(origem.codigo).includes(sku)) return false;
    if (destino && deId !== paraId) {
      if (!destino.codigo && destino.status === "cheia") return false;
      if (skusDaPosicao(destino.codigo).includes(sku)) return false;
    }
    if (deId && paraId && deId === paraId) return true;
    const posicoes = s.posicoes.map((p) => {
      if (deId && p.id === deId)
        return { ...p, codigo: codigoArmazenado(skusDaPosicao(p.codigo).filter((x) => x !== sku)) };
      if (paraId && p.id === paraId)
        return { ...p, codigo: codigoArmazenado([...skusDaPosicao(p.codigo), sku]) };
      return p;
    });
    const alteracoes = [
      ...s.alteracoes,
      { id: uid(), codigo: sku, de: deId, para: paraId, dataHora: agora() },
    ];
    const produtos = s.produtos.map((p) => (p.codigo === sku ? { ...p, posicaoId: paraId } : p));
    set({ posicoes, alteracoes, produtos });
    void persistir({ ...s, posicoes, alteracoes, produtos });
    enfileirarMudancas(s.posicoes, posicoes);
    const de = s.posicoes.find((p) => p.id === deId) ?? null;
    const para = posicoes.find((p) => p.id === paraId) ?? null;
    registrarAuditoria({
      tipo: acao === "reversao" ? "reversao" : "enderecamento",
      acao: acao === "reversao" ? "REVERSÃO DE ENDEREÇAMENTO" : "RELOCAÇÃO",
      sku,
      de: de ? enderecoCompleto(de) : null,
      para: para ? enderecoCompleto(para) : null,
    });
    return true;
  },

  /** Correção pontual do código já gravado (permite editar caractere a caractere). */
  substituirSku: (posId, antigo, novo) => {
    const s = get();
    const sku = extrairSku(novo);
    if (!sku) return { ok: false, msg: "Código inválido." };
    const existe = s.produtos.some((p) => p.codigo === sku) || s.materiais.some((m) => m.sku === sku);
    if (!existe && !s.config.permitirCodigosNovos)
      return { ok: false, sku, msg: "Código não encontrado na base." };
    const pos = s.posicoes.find((p) => p.id === posId);
    if (!pos) return { ok: false, msg: "Posição inexistente." };
    const atuais = skusDaPosicao(pos.codigo);
    if (!atuais.includes(antigo))
      return { ok: false, sku, msg: "O código que você deseja corrigir não está mais nesta posição." };
    if (sku !== antigo && atuais.includes(sku))
      return { ok: false, sku, msg: "Este SKU já está nesta posição." };
    if (sku !== antigo && s.posicoes.some((p) => p.id !== posId && skusDaPosicao(p.codigo).includes(sku)))
      return { ok: false, sku, msg: "Este SKU já está endereçado em outra posição." };
    const posicoes = s.posicoes.map((p) =>
      p.id === posId
        ? { ...p, codigo: codigoArmazenado(atuais.map((x) => (x === antigo ? sku : x))) }
        : p,
    );
    const alteracoes = [
      ...s.alteracoes,
      { id: uid(), codigo: sku, de: posId, para: posId, dataHora: agora() },
    ];
    set({ posicoes, alteracoes });
    void persistir({ ...s, posicoes, alteracoes });
    enfileirarMudancas(s.posicoes, posicoes);
    registrarAuditoria({
      tipo: "enderecamento",
      acao: "CORREÇÃO DE CÓDIGO",
      sku,
      de: enderecoCompleto(pos),
      para: enderecoCompleto(pos),
      detalhes: {
        endereco: enderecoCompleto(pos),
        codigoAnterior: antigo,
        codigoNovo: sku,
      },
    });
    return { ok: true, sku };
  },

  exportar: async () => {
    // Captura imutável: exportar nunca puxa nem sobrescreve o mapa atual.
    const s = get();
    if (!s.base) return null;
    const online = typeof navigator === "undefined" || navigator.onLine;
    // 3. o arquivo-modelo é sempre o último importado (guardado na nuvem);
    //    o cache do aparelho só entra em cena quando não há rede.
    const buf = (online ? await baixarOriginal() : null) ?? (await idbGet<ArrayBuffer>(K_FILE));
    if (!buf) return null;

    const changes = s.posicoes
      .filter((p) => p.sheetRow > 0)
      // na planilha os dois SKUs saem juntos: "12345;67890"
      .map((p) => ({ sheetRow: p.sheetRow, codigo: rotuloCodigos(p.codigo) || null }));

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
    set({ versoes });
    await idbSet(K_VER, versoes);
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
      // uma posição CHEIA/BLOQUEADA nunca é sugerida para novo endereçamento
      if (p && !p.codigo && (p.status ?? "livre") !== "cheia") return p.id;
    }
  return null;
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
  const porCodigo = new Map<string, Position>();
  for (const p of posicoes) for (const sku of skusDaPosicao(p.codigo)) porCodigo.set(sku, p);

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

