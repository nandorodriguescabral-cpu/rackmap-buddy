/**
 * Fila de sincronização offline (Etapa 1).
 *
 * A bipagem nunca espera a rede: a alteração é aplicada localmente, entra na
 * fila e é enviada em segundo plano. Se a conexão cair, a fila persiste no
 * IndexedDB e é reenviada quando a internet voltar.
 */
import { get as idbGet, set as idbSet } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { K, linhaPosicao } from "./cloud";
import type { Position } from "./types";

type ItemFila = { pos: Position; em: string };

let fila: ItemFila[] = [];
let carregada = false;
let enviando = false;
let ligado = false;
let ouvintes: ((pendentes: number) => void)[] = [];

const avisar = () => ouvintes.forEach((f) => f(fila.length));
const gravar = () => idbSet(K.FILA, fila);

async function carregar() {
  if (carregada) return;
  fila = ((await idbGet(K.FILA)) as ItemFila[] | undefined) ?? [];
  carregada = true;
  avisar();
}

export function aoMudarFila(fn: (pendentes: number) => void) {
  ouvintes.push(fn);
  fn(fila.length);
  return () => {
    ouvintes = ouvintes.filter((o) => o !== fn);
  };
}

export const pendentes = () => fila.length;

/** Estado local ainda não confirmado pelo banco — nunca pode ser trocado pela cópia remota. */
export async function posicoesPendentes(): Promise<Position[]> {
  await carregar();
  return fila.map((i) => i.pos);
}

/** Espera um envio em andamento terminar e tenta enviar o que restou. */
export async function enviarFilaAguardando(): Promise<void> {
  for (let i = 0; i < 40 && enviando; i++) await new Promise((r) => setTimeout(r, 150));
  await enviarFila();
}

/** Descarta a fila pendente (usado quando uma planilha é apagada). */
export async function limparFila() {
  fila = [];
  await gravar();
  avisar();
}

/** Enfileira o estado final de uma ou mais posições. */
export function enfileirar(posicoes: Position[]) {
  if (!posicoes.length) return;
  const em = new Date().toISOString();
  for (const pos of posicoes) {
    fila = fila.filter((i) => i.pos.id !== pos.id); // mantém apenas o último estado
    fila.push({ pos, em });
  }
  void gravar();
  avisar();
  void enviarFila();
}

/** Envia o que estiver pendente. Em caso de falha, a fila é preservada. */
export async function enviarFila(): Promise<{ enviados: number; erro?: string }> {
  await carregar();
  if (enviando || !fila.length) return { enviados: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { enviados: 0 };

  enviando = true;
  const lote = [...fila];
  try {
    const { error } = await supabase.from("posicoes").upsert(lote.map((i) => linhaPosicao(i.pos)));
    if (error) throw new Error(error.message);
    const ids = new Set(lote.map((i) => i.pos.id));
    fila = fila.filter((i) => !ids.has(i.pos.id) || i.em > (lote.find((l) => l.pos.id === i.pos.id)?.em ?? ""));
    await gravar();
    avisar();
    return { enviados: lote.length };
  } catch (e) {
    return { enviados: 0, erro: e instanceof Error ? e.message : "Falha ao sincronizar" };
  } finally {
    enviando = false;
  }
}

/** Liga o reenvio automático quando a conexão volta. */
export function iniciarSync() {
  if (ligado || typeof window === "undefined") return;
  ligado = true;
  void carregar().then(() => enviarFila());
  window.addEventListener("online", () => void enviarFila());
  window.addEventListener("focus", () => void enviarFila());
}

export const estaOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine);
