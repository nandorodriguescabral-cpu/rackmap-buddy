/** Capacidade física real da posição oficial (independente do SKU). */
export type StatusFisico = "livre" | "ocupada" | "cheia";

export type Position = {
  /** unique id: estacao|rack-linha-coluna */
  id: string;
  /** rótulo curto: rack-linha-coluna */
  label: string;
  rack: number;
  linha: string;
  coluna: string;
  estacao: string;
  /** 1-based row index in the original worksheet (for surgical patching) */
  sheetRow: number;
  codigo: string | null;
  /** capacidade física real; ausente = "livre" */
  status?: StatusFisico;
};

export type Produto = {
  codigo: string;
  descricao: string;
  posicaoId: string | null;
};

export type Alteracao = {
  id: string;
  codigo: string;
  de: string | null; // posicao id anterior
  para: string | null; // nova posicao id
  dataHora: string;
};

export type Versao = {
  id: string;
  numero: number;
  dataHora: string;
  nomeArquivo: string;
  quantidadeAlteracoes: number;
  alteracoes: Alteracao[];
};

export type BaseData = {
  nomeArquivoOriginal: string;
  sheetName: string;
  codigoColLetter: string;
  headerRow: number;
  posicoes: Position[];
  produtos: Produto[];
  importadoEm: string;
};

export const posLabel = (id: string) => id;
export const parsePos = (id: string) => {
  const [rack, linha, coluna] = id.split("-");
  return { rack: Number(rack), linha, coluna };
};
