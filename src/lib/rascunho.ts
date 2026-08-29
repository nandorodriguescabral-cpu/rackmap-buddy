/**
 * RASCUNHO DE REORGANIZAÇÃO (Nível 3 do VD ROCCO).
 *
 * Um rascunho é um PLANEJAMENTO: nada aqui altera o banco oficial enquanto o
 * usuário não escolher APLICAR. Ele permite montar racks novos (Linha de
 * Separação, Porta-Palete ou personalizados), mover SKUs entre eles e comparar
 * o endereço ATUAL com o PLANEJADO antes de efetivar.
 *
 * Cada item planejado pode ser:
 *   - SINCRONIZAR COM PLANILHA -> ao aplicar, grava no endereço oficial;
 *   - SOMENTE VD ROCCO         -> ao aplicar, fica só como registro/auditoria.
 */
import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "./auditoria";
import { useAuth } from "./auth";
import { carregarPortaPalete, salvarPosicaoPP, type PosicaoPP } from "./portapalete";

export type TipoRack = "separacao" | "porta_palete" | "personalizado";

export const NOME_TIPO: Record<TipoRack, string> = {
  separacao: "Linha de Separação",
  porta_palete: "Porta-Palete",
  personalizado: "Personalizado",
};

export type RackRascunho = {
  id: string;
  tipo: TipoRack;
  nome: string;
  rua: string;
  rack: string;
  linhas: string[];
  colunas: string[];
  /** espaços internos por coluna (Porta-Palete usa 6; separação usa 1) */
  slots: number;
};

export type ItemRascunho = {
  id: string;
  sku: string;
  descricao: string;
  /** endereço oficial atual, apenas informativo */
  atual: string | null;
  atualPosId: string | null;
  /** destino planejado */
  rackId: string | null;
  linha: string | null;
  coluna: string | null;
  slot: number;
  caixas: number;
  /** false = alteração fica somente no VD ROCCO (não altera a planilha) */
  sincronizar: boolean;
};

export type DadosRascunho = { racks: RackRascunho[]; itens: ItemRascunho[] };

export type Rascunho = {
  id: string;
  nome: string;
  status: string;
  dados: DadosRascunho;
  usuarioNome: string;
  atualizadoEm: string;
};

export const uid = () => Math.random().toString(36).slice(2, 10);

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const colunasPadrao = (n: number) => Array.from({ length: n }, (_, i) => LETRAS[i] ?? `C${i + 1}`);
/** Linhas exibidas de cima para baixo: 5, 4, 3, 2, 1. */
export const linhasPadrao = (n: number) => Array.from({ length: n }, (_, i) => String(n - i));

export const rackVazio = (tipo: TipoRack): RackRascunho => ({
  id: uid(),
  tipo,
  nome: NOME_TIPO[tipo],
  rua: "1",
  rack: "1",
  linhas: linhasPadrao(tipo === "porta_palete" ? 5 : 4),
  colunas: colunasPadrao(tipo === "porta_palete" ? 5 : 3),
  slots: tipo === "porta_palete" ? 6 : 1,
});

const dadosVazios = (): DadosRascunho => ({ racks: [], itens: [] });

const normalizarDados = (v: unknown): DadosRascunho => {
  const d = (v ?? {}) as Partial<DadosRascunho>;
  return { racks: Array.isArray(d.racks) ? d.racks : [], itens: Array.isArray(d.itens) ? d.itens : [] };
};

const mapear = (r: {
  id: string;
  nome: string;
  status: string;
  dados: unknown;
  usuario_nome: string;
  updated_at: string;
}): Rascunho => ({
  id: r.id,
  nome: r.nome,
  status: r.status,
  dados: normalizarDados(r.dados),
  usuarioNome: r.usuario_nome,
  atualizadoEm: r.updated_at,
});

/** Rótulo sempre na ordem Rua → Rack → Linha → Coluna (→ Espaço). */
export function enderecoPlanejado(rack: RackRascunho, item: ItemRascunho): string {
  const partes = [
    `Rua ${rack.rua}`,
    rack.tipo === "porta_palete" ? "Porta-Palete" : null,
    `Rack ${rack.rack}`,
    item.linha ? `Linha ${item.linha}` : null,
    item.coluna ? `Coluna ${item.coluna}` : null,
    rack.slots > 1 ? `Espaço ${item.slot}` : null,
  ].filter(Boolean);
  return partes.join(" • ");
}

/** id oficial de uma posição da Linha de Separação. */
export const idOficialSeparacao = (rack: RackRascunho, item: ItemRascunho) =>
  `${rack.rua}|${rack.rack}-${item.linha}-${item.coluna}`;

export async function listarRascunhos(): Promise<Rascunho[]> {
  const { data, error } = await supabase
    .from("rascunhos")
    .select("id, nome, status, dados, usuario_nome, updated_at")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapear);
}

export async function criarRascunho(nome: string): Promise<Rascunho> {
  const { usuario, perfil } = useAuth.getState();
  const { data, error } = await supabase
    .from("rascunhos")
    .insert({
      nome: nome || "Rascunho",
      user_id: usuario?.id ?? null,
      usuario_nome: perfil?.nome || perfil?.email || "",
      dados: dadosVazios() as never,
    })
    .select("id, nome, status, dados, usuario_nome, updated_at")
    .single();
  if (error) throw new Error(error.message);
  registrarAuditoria({ tipo: "administracao", acao: `RASCUNHO CRIADO — ${nome}` });
  return mapear(data);
}

export async function salvarRascunho(id: string, nome: string, dados: DadosRascunho): Promise<void> {
  const { error } = await supabase
    .from("rascunhos")
    .update({ nome, dados: dados as never })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function removerRascunho(id: string, nome: string): Promise<void> {
  const { error } = await supabase.from("rascunhos").delete().eq("id", id);
  if (error) throw new Error(error.message);
  registrarAuditoria({ tipo: "administracao", acao: `RASCUNHO CANCELADO — ${nome}` });
}

export type ResultadoAplicacao = {
  oficiais: number;
  somenteVd: number;
  ignorados: number;
  mensagens: string[];
};

type AplicarDeps = {
  /** grava no endereço oficial da Linha de Separação (store.definirCodigo) */
  definirCodigo: (posId: string, sku: string) => { ok: boolean; msg?: string };
  /** ids oficiais existentes na estrutura atual da planilha */
  idsOficiais: Set<string>;
};

const casaPP = (p: PosicaoPP, rack: RackRascunho, item: ItemRascunho) =>
  (p.rua ?? "") === rack.rua &&
  (p.rack ?? "") === rack.rack &&
  (p.linha ?? "") === (item.linha ?? "") &&
  (p.coluna ?? "") === (item.coluna ?? "");

/**
 * Efetiva o rascunho. Só é chamado quando o usuário escolhe APLICAR.
 * Itens sem destino são ignorados; itens "somente VD ROCCO" e racks
 * personalizados apenas geram registro de auditoria.
 */
export async function aplicarRascunho(r: Rascunho, deps: AplicarDeps): Promise<ResultadoAplicacao> {
  const out: ResultadoAplicacao = { oficiais: 0, somenteVd: 0, ignorados: 0, mensagens: [] };
  const racks = new Map(r.dados.racks.map((x) => [x.id, x]));
  let pp: PosicaoPP[] | null = null;

  for (const item of r.dados.itens) {
    const rack = item.rackId ? racks.get(item.rackId) : undefined;
    if (!rack || !item.linha || !item.coluna) {
      out.ignorados += 1;
      continue;
    }
    const destino = enderecoPlanejado(rack, item);

    // registro sempre acontece: o rascunho é rastreável
    const auditar = (acao: string) =>
      registrarAuditoria({
        tipo: "enderecamento",
        acao,
        sku: item.sku,
        de: item.atual,
        para: destino,
        detalhes: { rascunho: r.nome, tipo: rack.tipo, caixas: item.caixas },
      });

    if (!item.sincronizar || rack.tipo === "personalizado") {
      out.somenteVd += 1;
      auditar("RASCUNHO APLICADO — somente VD ROCCO");
      continue;
    }

    if (rack.tipo === "separacao") {
      const posId = idOficialSeparacao(rack, item);
      if (!deps.idsOficiais.has(posId)) {
        out.somenteVd += 1;
        out.mensagens.push(`${item.sku}: ${destino} não existe na planilha — registrado somente no VD ROCCO.`);
        auditar("RASCUNHO APLICADO — posição fora da planilha");
        continue;
      }
      const res = deps.definirCodigo(posId, item.sku);
      if (res.ok) {
        out.oficiais += 1;
        auditar("RASCUNHO APLICADO — Linha de Separação");
      } else {
        out.ignorados += 1;
        out.mensagens.push(`${item.sku}: ${res.msg ?? "não foi possível endereçar"}.`);
      }
      continue;
    }

    // Porta-Palete
    pp ??= await carregarPortaPalete();
    const alvo = pp.find((p) => casaPP(p, rack, item));
    if (!alvo) {
      out.somenteVd += 1;
      out.mensagens.push(`${item.sku}: ${destino} não existe no Porta-Palete — registrado somente no VD ROCCO.`);
      auditar("RASCUNHO APLICADO — posição fora da planilha");
      continue;
    }
    const itens = alvo.itens.some((i) => i.sku === item.sku)
      ? alvo.itens.map((i) => (i.sku === item.sku ? { ...i, caixas: Math.max(1, item.caixas) } : i))
      : [...alvo.itens, { sku: item.sku, caixas: Math.max(1, item.caixas) }];
    const salvo = await salvarPosicaoPP(alvo, itens);
    pp = pp.map((p) => (p.id === salvo.id ? salvo : p));
    out.oficiais += 1;
    auditar("RASCUNHO APLICADO — Porta-Palete");
  }

  const { error } = await supabase.from("rascunhos").update({ status: "aplicado" }).eq("id", r.id);
  if (error) throw new Error(error.message);
  registrarAuditoria({
    tipo: "administracao",
    acao: `RASCUNHO APLICADO — ${r.nome}`,
    detalhes: { oficiais: out.oficiais, somenteVd: out.somenteVd, ignorados: out.ignorados },
  });
  return out;
}
