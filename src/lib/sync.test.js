import { expect, mock, test } from "bun:test";
let saved = [];
let acknowledge;
mock.module("idb-keyval", () => ({ get: async () => saved, set: async (_key, value) => { saved = structuredClone(value); } }));
mock.module("./cloud", () => ({ K: { FILA: "fila" }, linhaPosicao: (p) => p }));
mock.module("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ upsert: () => new Promise((resolve) => { acknowledge = resolve; }) }) } }));
const sync = await import("./sync");
test("Bipes durante envio não são removidos pela confirmação do lote anterior", async () => {
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  const p = { id: "PDV|1-1-A", codigo: "12345" };
  await sync.enfileirarPersistente([p], false);
  const envio = sync.enviarFila();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await sync.enfileirarPersistente([{ ...p, codigo: "12345;54321" }], false);
  acknowledge({ error: null });
  await envio;
  expect((await sync.posicoesPendentes()).map((p) => p.codigo)).toEqual(["12345;54321"]);
  expect(saved[0].pos.codigo).toBe("12345;54321");
});