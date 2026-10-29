import { codigoArmazenado, normalizarSku, skusDaPosicao } from "./sku";
import type { Position } from "./types";

export function prepararLote(texto: string, posId: string, posicoes: Position[], cadastro: Iterable<string>) {
  const recebidos = texto.split(/[\r\n\t;,]+/).map((s) => s.trim()).filter(Boolean);
  const invalidos = recebidos.filter((s) => !/^\d+$/.test(s));
  const validos = recebidos.filter((s) => /^\d+$/.test(s)).map(normalizarSku);
  const unicos = [...new Set(validos)];
  const conhecidos = new Set(cadastro);
  const destino = posicoes.find((p) => p.id === posId);
  const existentes = skusDaPosicao(destino?.codigo);
  const conflitos = unicos.flatMap((sku) => posicoes
    .filter((p) => p.id !== posId && skusDaPosicao(p.codigo).includes(sku))
    .map((p) => ({ sku, posId: p.id, endereco: `${p.estacao} · ${p.label}` })));
  const novos = unicos.filter((sku) => !existentes.includes(sku));
  return {
    recebidos: recebidos.length, validos: unicos, invalidos,
    duplicados: validos.length - unicos.length,
    jaNestaPosicao: unicos.filter((sku) => existentes.includes(sku)),
    conflitos, naoEncontrados: unicos.filter((sku) => !conhecidos.has(sku)), novos,
    codigo: codigoArmazenado([...existentes, ...novos]),
    destinoExiste: Boolean(destino),
  };
}