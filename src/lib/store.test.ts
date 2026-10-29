import { expect, mock, test } from "bun:test";
const cache = new Map<string, unknown>();
let fila: unknown[] = [];
mock.module("idb-keyval", () => ({ get: async (k: string) => cache.get(k), set: async (k: string, v: unknown) => { cache.set(k, structuredClone(v)); } }));
mock.module("./cloud", () => ({ K: { BASE: "base", ALT: "alt", VER: "ver", ORIGINAL: "original", CFG: "cfg" }, baixarOriginal: async () => null, puxarDaNuvem: async () => ({ posicoes: [], base: null }) }));
mock.module("./sync", () => ({ aoMudarFila: () => {}, enfileirar: () => {}, enfileirarPersistente: async (p: unknown[]) => { fila = structuredClone(p); }, enviarFila: async () => {}, iniciarSync: () => {}, posicoesPendentes: async () => fila }));
mock.module("@/integrations/supabase/client", () => ({ supabase: {} }));
mock.module("./materiais", () => ({ carregarMateriais: async () => [] }));
mock.module("./auditoria", () => ({ registrarAuditoria: () => {} }));
mock.module("./estrutura", () => ({ confirmarEstrutura: async () => {} }));
mock.module("./fontes", () => ({ fontesEmMemoria: () => ({}), carregarFontes: async () => ({}), apagarFonte: async () => {} }));
const { useApp } = await import("./store");

test("A/E/H: lote íntegro, fila persistente e releitura do cache; conflito não modifica nada", async () => {
  const dez = Array.from({ length: 10 }, (_, i) => String(12345 + i));
  const pdv = { id: "PDV|1-1-A", label: "1-1-A", estacao: "PDV", rack: 1, linha: "1", coluna: "A", sheetRow: 2, codigo: "0012345" };
  useApp.setState({ posicoes: [pdv], produtos: [], materiais: [], config: { permitirCodigosNovos: true, rotuloIndicador: "Posições" } });
  expect(await useApp.getState().enderecarEmMassa(pdv.id, dez.join("\n"))).toEqual({ ok: true, quantidade: 10 });
  const esperado = "0012345;" + dez.join(";");
  expect(useApp.getState().posicoes[0]?.codigo).toBe(esperado);
  expect(fila).toEqual([{ ...pdv, codigo: esperado }]);
  useApp.setState({ posicoes: [] });
  await useApp.getState().carregar();
  expect(useApp.getState().posicoes[0]?.codigo).toBe(esperado);
  const antes = JSON.stringify(useApp.getState().posicoes);
  const resultado = await useApp.getState().enderecarEmMassa("inexistente", "12345");
  expect(resultado.ok).toBe(false);
  expect(JSON.stringify(useApp.getState().posicoes)).toBe(antes);
});