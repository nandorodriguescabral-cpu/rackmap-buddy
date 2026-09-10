import { get as idbGet, set as idbSet } from "idb-keyval";

export type DirecaoDinamica = "horizontal" | "vertical";

/**
 * Situação física da posição, independente do produto:
 * livre = pode receber produto | ocupada = tem produto | cheia = sem espaço físico.
 */
export type StatusPosicao = "livre" | "ocupada" | "cheia";

export type PosicaoDinamica = {
  id: string;
  linha: number;
  coluna: number;
  sku: string | null;
  descricao: string;
  status: StatusPosicao;
  atualizadoEm: string | null;
};

/** A posição só conta como livre quando não tem produto e não está bloqueada. */
export const statusPosicao = (p: PosicaoDinamica): StatusPosicao =>
  p.status === "cheia" ? "cheia" : p.sku ? "ocupada" : "livre";

export type RackDinamico = {
  id: string;
  nome: string;
  linhas: number;
  colunas: number;
  direcao: DirecaoDinamica;
  posicoes: PosicaoDinamica[];
  criadoEm: string;
  atualizadoEm: string;
};

export type ConfiguracaoRackDinamico = Pick<RackDinamico, "nome" | "linhas" | "colunas" | "direcao">;

const CHAVE = "rocco.enderecamento-dinamico.v1";
const EVENTO_ATUALIZACAO = "rocco:enderecamento-dinamico-atualizado";
const CANAL_ATUALIZACAO = "rocco-enderecamento-dinamico";

export type LocalizacaoDinamica = {
  rackId: string;
  rackNome: string;
  posicaoId: string;
  linha: number;
  coluna: number;
  colunaRotulo: string;
  sku: string;
  descricao: string;
};

export type IndiceEnderecamentoDinamico = {
  porSku: Map<string, LocalizacaoDinamica[]>;
  /** rackId + rack em minúsculas → posições daquele rack */
  porRack: Map<string, LocalizacaoDinamica[]>;
  /** chave "rackId|posicaoId" → localização */
  porPosicao: Map<string, LocalizacaoDinamica>;
  /** texto pré-normalizado por SKU, para filtrar sem varrer tudo de novo */
  entradas: { sku: string; descricao: string; texto: string; locais: LocalizacaoDinamica[] }[];
  skus: string[];
};

export function rotuloColuna(indice: number): string {
  let valor = indice + 1;
  let resultado = "";
  while (valor > 0) {
    valor -= 1;
    resultado = String.fromCharCode(65 + (valor % 26)) + resultado;
    valor = Math.floor(valor / 26);
  }
  return resultado;
}

export const idPosicaoDinamica = (linha: number, coluna: number) => `${linha}${rotuloColuna(coluna)}`;

export function criarPosicoes(linhas: number, colunas: number): PosicaoDinamica[] {
  return Array.from({ length: linhas }, (_, linha) =>
    Array.from({ length: colunas }, (_, coluna) => ({
      id: idPosicaoDinamica(linha + 1, coluna),
      linha: linha + 1,
      coluna,
      sku: null,
      descricao: "",
      status: "livre" as StatusPosicao,
      atualizadoEm: null,
    })),
  ).flat();
}

export function sequenciaPosicoes(rack: RackDinamico): string[] {
  const ids: string[] = [];
  if (rack.direcao === "horizontal") {
    for (let linha = 1; linha <= rack.linhas; linha += 1)
      for (let coluna = 0; coluna < rack.colunas; coluna += 1) ids.push(idPosicaoDinamica(linha, coluna));
  } else {
    for (let coluna = 0; coluna < rack.colunas; coluna += 1)
      for (let linha = 1; linha <= rack.linhas; linha += 1) ids.push(idPosicaoDinamica(linha, coluna));
  }
  return ids;
}

export function redimensionarRack(
  rack: RackDinamico,
  configuracao: ConfiguracaoRackDinamico,
): { rack: RackDinamico; removidasPreenchidas: PosicaoDinamica[] } {
  const mantidas = new Map(rack.posicoes.map((posicao) => [posicao.id, posicao]));
  const novas = criarPosicoes(configuracao.linhas, configuracao.colunas).map((posicao) =>
    mantidas.get(posicao.id) ?? posicao,
  );
  const idsNovos = new Set(novas.map((posicao) => posicao.id));
  const removidasPreenchidas = rack.posicoes.filter((posicao) => posicao.sku && !idsNovos.has(posicao.id));
  return {
    rack: { ...rack, ...configuracao, posicoes: novas, atualizadoEm: new Date().toISOString() },
    removidasPreenchidas,
  };
}

export async function listarRacksDinamicos(): Promise<RackDinamico[]> {
  return ((await idbGet(CHAVE)) as RackDinamico[] | undefined) ?? [];
}

export async function salvarRacksDinamicos(racks: RackDinamico[]): Promise<void> {
  await idbSet(CHAVE, racks);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENTO_ATUALIZACAO));
    if ("BroadcastChannel" in window) {
      const canal = new BroadcastChannel(CANAL_ATUALIZACAO);
      canal.postMessage("atualizado");
      canal.close();
    }
  }
}

export const normalizarTexto = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function criarIndiceEnderecamentoDinamico(racks: RackDinamico[]): IndiceEnderecamentoDinamico {
  const porSku = new Map<string, LocalizacaoDinamica[]>();
  const porRack = new Map<string, LocalizacaoDinamica[]>();
  const porPosicao = new Map<string, LocalizacaoDinamica>();
  for (const rack of racks) {
    for (const posicao of rack.posicoes) {
      if (!posicao.sku) continue;
      const localizacao: LocalizacaoDinamica = {
        rackId: rack.id,
        rackNome: rack.nome,
        posicaoId: posicao.id,
        linha: posicao.linha,
        coluna: posicao.coluna,
        colunaRotulo: rotuloColuna(posicao.coluna),
        sku: posicao.sku,
        descricao: posicao.descricao,
      };
      const atuais = porSku.get(posicao.sku) ?? [];
      atuais.push(localizacao);
      porSku.set(posicao.sku, atuais);
      const doRack = porRack.get(rack.id) ?? [];
      doRack.push(localizacao);
      porRack.set(rack.id, doRack);
      porPosicao.set(`${rack.id}|${posicao.id}`, localizacao);
    }
  }
  for (const localizacoes of porSku.values()) {
    localizacoes.sort((a, b) =>
      a.rackNome.localeCompare(b.rackNome, "pt-BR", { numeric: true }) ||
      a.linha - b.linha || a.coluna - b.coluna,
    );
  }
  const entradas = [...porSku.entries()].map(([sku, locais]) => {
    const descricao = locais.find((l) => l.descricao)?.descricao ?? "";
    const posicoes = locais
      .map((l) => `${l.rackNome} ${l.posicaoId} l${l.linha} c${l.colunaRotulo}`)
      .join(" ");
    return { sku, descricao, texto: normalizarTexto(`${sku} ${descricao} ${posicoes}`), locais };
  });
  entradas.sort((a, b) => a.sku.localeCompare(b.sku));
  return { porSku, porRack, porPosicao, entradas, skus: [...porSku.keys()] };
}

/** Busca somente dentro do Endereçamento Dinâmico, usando o índice pronto. */
export function buscarNoDinamico(indice: IndiceEnderecamentoDinamico, termo: string, limite = 40) {
  const alvo = normalizarTexto(termo);
  if (!alvo) return [];
  const partes = alvo.split(" ").filter(Boolean);
  const achados: typeof indice.entradas = [];
  for (const entrada of indice.entradas) {
    if (partes.every((p) => entrada.texto.includes(p))) {
      achados.push(entrada);
      if (achados.length >= limite) break;
    }
  }
  return achados;
}

export function rotuloLocalizacaoDinamica(localizacao: LocalizacaoDinamica): string {
  return `${localizacao.rackNome} → Linha ${localizacao.linha} → Coluna ${localizacao.colunaRotulo}`;
}

export function ouvirRacksDinamicos(onAtualizar: (racks: RackDinamico[]) => void): () => void {
  let ativo = true;
  const recarregar = () => {
    void listarRacksDinamicos().then((racks) => {
      if (ativo) onAtualizar(racks);
    });
  };
  const eventoLocal = () => recarregar();
  window.addEventListener(EVENTO_ATUALIZACAO, eventoLocal);
  const canal = "BroadcastChannel" in window ? new BroadcastChannel(CANAL_ATUALIZACAO) : null;
  if (canal) canal.onmessage = recarregar;
  recarregar();
  return () => {
    ativo = false;
    window.removeEventListener(EVENTO_ATUALIZACAO, eventoLocal);
    canal?.close();
  };
}

export function novoRackDinamico(configuracao: ConfiguracaoRackDinamico): RackDinamico {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ...configuracao,
    posicoes: criarPosicoes(configuracao.linhas, configuracao.colunas),
    criadoEm: agora,
    atualizadoEm: agora,
  };
}