/**
 * Endereçamento Dinâmico no banco central.
 *
 * O aparelho guarda apenas um espelho (cache) para abrir instantâneo; a fonte
 * oficial deste módulo é o banco, compartilhado entre celular, tablet e
 * computador. Nada aqui altera o Endereçamento Oficial nem a Base Geral.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { criarPosicoes, type PosicaoDinamica, type RackDinamico } from "./enderecamento-dinamico";

const CACHE = "rocco.enderecamento-dinamico.cache.v2";

export type EstadoSync = "sincronizado" | "sincronizando" | "offline";

let estado: EstadoSync = "sincronizando";
let ouvintesEstado: ((e: EstadoSync) => void)[] = [];
let ouvintesRacks: ((racks: RackDinamico[]) => void)[] = [];
let memoria: RackDinamico[] | null = null;
let canal: ReturnType<typeof supabase.channel> | null = null;

const definirEstado = (novo: EstadoSync) => {
  estado = novo;
  ouvintesEstado.forEach((fn) => fn(novo));
};

export const estadoSyncAtual = () => estado;

export function aoMudarEstadoSync(fn: (e: EstadoSync) => void) {
  ouvintesEstado.push(fn);
  fn(estado);
  return () => {
    ouvintesEstado = ouvintesEstado.filter((o) => o !== fn);
  };
}

const publicar = (racks: RackDinamico[]) => {
  memoria = racks;
  void idbSet(CACHE, racks);
  ouvintesRacks.forEach((fn) => fn(racks));
};

/** Lê racks + posições do banco e monta a estrutura completa. */
export async function buscarRacksDinamicos(): Promise<RackDinamico[]> {
  const [{ data: racks, error: erroRacks }, { data: posicoes, error: erroPos }] = await Promise.all([
    supabase.from("racks_dinamicos").select("*").order("nome"),
    supabase.from("posicoes_dinamicas").select("*"),
  ]);
  if (erroRacks) throw new Error(erroRacks.message);
  if (erroPos) throw new Error(erroPos.message);

  const porRack = new Map<string, Map<string, PosicaoDinamica>>();
  for (const linha of posicoes ?? []) {
    const mapa = porRack.get(linha.rack_id) ?? new Map<string, PosicaoDinamica>();
    mapa.set(linha.posicao_id, {
      id: linha.posicao_id,
      linha: linha.linha,
      coluna: linha.coluna,
      sku: linha.sku,
      descricao: linha.descricao ?? "",
      status: linha.status === "cheia" ? "cheia" : linha.sku ? "ocupada" : "livre",
      atualizadoEm: linha.atualizado_em,
    });
    porRack.set(linha.rack_id, mapa);
  }

  return (racks ?? []).map((r) => {
    const salvas = porRack.get(r.id);
    const grade = criarPosicoes(r.linhas, r.colunas).map((p) => salvas?.get(p.id) ?? p);
    return {
      id: r.id,
      nome: r.nome,
      linhas: r.linhas,
      colunas: r.colunas,
      direcao: r.direcao === "vertical" ? "vertical" : "horizontal",
      posicoes: grade,
      criadoEm: r.criado_em,
      atualizadoEm: r.atualizado_em,
    } satisfies RackDinamico;
  });
}

async function revalidar() {
  definirEstado("sincronizando");
  try {
    const racks = await buscarRacksDinamicos();
    publicar(racks);
    definirEstado("sincronizado");
  } catch {
    definirEstado("offline");
  }
}

/**
 * Entrega o cache imediatamente, revalida no banco e mantém a lista viva com
 * atualizações em tempo real vindas de outros aparelhos.
 */
export function ouvirRacksDinamicosCloud(onAtualizar: (racks: RackDinamico[]) => void): () => void {
  ouvintesRacks.push(onAtualizar);
  if (memoria) onAtualizar(memoria);
  else void idbGet(CACHE).then((cache) => {
    if (!memoria && cache) {
      memoria = cache as RackDinamico[];
      onAtualizar(memoria);
    }
  });

  void revalidar();

  if (!canal && typeof window !== "undefined") {
    canal = supabase
      .channel("enderecamento-dinamico")
      .on("postgres_changes", { event: "*", schema: "public", table: "racks_dinamicos" }, () => void revalidar())
      .on("postgres_changes", { event: "*", schema: "public", table: "posicoes_dinamicas" }, () => void revalidar())
      .subscribe();
  }

  const aoVoltar = () => void revalidar();
  window.addEventListener("online", aoVoltar);
  window.addEventListener("focus", aoVoltar);

  return () => {
    ouvintesRacks = ouvintesRacks.filter((fn) => fn !== onAtualizar);
    window.removeEventListener("online", aoVoltar);
    window.removeEventListener("focus", aoVoltar);
    if (!ouvintesRacks.length && canal) {
      void supabase.removeChannel(canal);
      canal = null;
    }
  };
}

const aplicarLocal = (racks: RackDinamico[]) => publicar(racks);

const linhasPosicao = (rackId: string, posicoes: PosicaoDinamica[]) =>
  posicoes.map((p) => ({
    rack_id: rackId,
    posicao_id: p.id,
    linha: p.linha,
    coluna: p.coluna,
    sku: p.sku,
    descricao: p.descricao,
    status: p.status === "cheia" ? "cheia" : p.sku ? "ocupada" : "livre",
    atualizado_em: p.atualizadoEm ?? new Date().toISOString(),
  }));

/** Precisa existir no banco quando tem produto ou está bloqueada como cheia. */
const relevante = (p: PosicaoDinamica) => Boolean(p.sku) || p.status === "cheia";

/** Cria ou atualiza um rack inteiro (estrutura + posições preenchidas). */
export async function salvarRackDinamicoCloud(rack: RackDinamico, racksAtuais: RackDinamico[]): Promise<void> {
  aplicarLocal(racksAtuais.some((r) => r.id === rack.id)
    ? racksAtuais.map((r) => (r.id === rack.id ? rack : r))
    : [...racksAtuais, rack]);
  definirEstado("sincronizando");
  try {
    const { error } = await supabase.from("racks_dinamicos").upsert({
      id: rack.id,
      nome: rack.nome,
      linhas: rack.linhas,
      colunas: rack.colunas,
      direcao: rack.direcao,
      atualizado_em: rack.atualizadoEm,
    });
    if (error) throw new Error(error.message);

    const preenchidas = rack.posicoes.filter(relevante);
    if (preenchidas.length) {
      const { error: erroPos } = await supabase
        .from("posicoes_dinamicas")
        .upsert(linhasPosicao(rack.id, preenchidas));
      if (erroPos) throw new Error(erroPos.message);
    }

    // remove do banco as posições que saíram da estrutura ou foram esvaziadas
    const validos = new Set(preenchidas.map((p) => p.id));
    const { data: existentes } = await supabase
      .from("posicoes_dinamicas")
      .select("posicao_id")
      .eq("rack_id", rack.id);
    const sobrando = (existentes ?? []).map((e) => e.posicao_id).filter((id) => !validos.has(id));
    if (sobrando.length) {
      const { error: erroDel } = await supabase
        .from("posicoes_dinamicas")
        .delete()
        .eq("rack_id", rack.id)
        .in("posicao_id", sobrando);
      if (erroDel) throw new Error(erroDel.message);
    }
    definirEstado("sincronizado");
  } catch (e) {
    definirEstado("offline");
    throw e;
  }
}

/** Grava uma única posição — caminho rápido usado pela bipagem. */
export async function salvarPosicaoDinamicaCloud(
  rack: RackDinamico,
  posicao: PosicaoDinamica,
  racksAtuais: RackDinamico[],
): Promise<void> {
  const atualizado: RackDinamico = {
    ...rack,
    atualizadoEm: new Date().toISOString(),
    posicoes: rack.posicoes.map((p) => (p.id === posicao.id ? posicao : p)),
  };
  aplicarLocal(racksAtuais.map((r) => (r.id === rack.id ? atualizado : r)));
  definirEstado("sincronizando");
  try {
    if (relevante(posicao)) {
      const { error } = await supabase.from("posicoes_dinamicas").upsert(linhasPosicao(rack.id, [posicao]));
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from("posicoes_dinamicas")
        .delete()
        .eq("rack_id", rack.id)
        .eq("posicao_id", posicao.id);
      if (error) throw new Error(error.message);
    }
    definirEstado("sincronizado");
  } catch (e) {
    definirEstado("offline");
    throw e;
  }
}

export async function excluirRackDinamicoCloud(id: string, racksAtuais: RackDinamico[]): Promise<void> {
  aplicarLocal(racksAtuais.filter((r) => r.id !== id));
  definirEstado("sincronizando");
  try {
    const { error } = await supabase.from("racks_dinamicos").delete().eq("id", id);
    if (error) throw new Error(error.message);
    definirEstado("sincronizado");
  } catch (e) {
    definirEstado("offline");
    throw e;
  }
}
