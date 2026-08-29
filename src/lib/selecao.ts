/**
 * MODO DE SELEÇÃO — usado na Pesquisa para escolher vários SKUs e levá-los
 * para o Rascunho de reorganização. A seleção sobrevive à navegação e ao
 * fechamento do app (localStorage) e NÃO altera nenhum endereço oficial.
 */
import { create } from "zustand";

export type SkuSelecionado = { sku: string; descricao: string; atual: string | null; atualPosId: string | null };

const K = "vd.selecao";

const ler = (): SkuSelecionado[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(K);
    return raw ? (JSON.parse(raw) as SkuSelecionado[]) : [];
  } catch {
    return [];
  }
};

const gravar = (v: SkuSelecionado[]) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(K, JSON.stringify(v));
  } catch {
    /* armazenamento cheio: a seleção continua em memória */
  }
};

type State = {
  modo: boolean;
  itens: SkuSelecionado[];
  ativarModo: (v: boolean) => void;
  alternar: (item: SkuSelecionado) => void;
  adicionar: (itens: SkuSelecionado[]) => void;
  limpar: () => void;
};

export const useSelecao = create<State>((set, get) => ({
  modo: false,
  itens: ler(),
  ativarModo: (v) => set({ modo: v }),
  alternar: (item) => {
    const atual = get().itens;
    const itens = atual.some((i) => i.sku === item.sku)
      ? atual.filter((i) => i.sku !== item.sku)
      : [...atual, item];
    gravar(itens);
    set({ itens });
  },
  adicionar: (novos) => {
    const atual = get().itens;
    const mapa = new Map(atual.map((i) => [i.sku, i]));
    for (const n of novos) mapa.set(n.sku, n);
    const itens = [...mapa.values()];
    gravar(itens);
    set({ itens });
  },
  limpar: () => {
    gravar([]);
    set({ itens: [], modo: false });
  },
}));
