/**
 * Cache inteligente em memória (stale-while-revalidate) para os dados
 * secundários já existentes: Caixas Fechadas, Layout Interno, imagens e SGI.
 *
 * NÃO é uma segunda fonte oficial de dados: cada função continua buscando no
 * banco central / IndexedDB como sempre. Aqui só evitamos:
 *  - consultas duplicadas simultâneas (dedupe da requisição em andamento);
 *  - refazer a mesma consulta enquanto o resultado ainda é válido;
 *  - esperar sem nada na tela (o valor em cache aparece na hora).
 */
import { useCallback, useEffect, useRef, useState } from "react";

type Entrada = { valor: unknown; em: number };

const memoria = new Map<string, Entrada>();
const emVoo = new Map<string, Promise<unknown>>();

/** Valor já disponível no cache (sem checar validade). */
export function valorEmCache<T>(chave: string): T | undefined {
  return memoria.get(chave)?.valor as T | undefined;
}

export function invalidarCache(chave?: string) {
  if (chave) memoria.delete(chave);
  else memoria.clear();
}

/**
 * Busca com dedupe: se a mesma consulta já estiver em andamento, reaproveita.
 * Se o cache ainda estiver válido (ttl), devolve sem consultar de novo.
 */
export function buscarComCache<T>(chave: string, fn: () => Promise<T>, ttl = 60_000): Promise<T> {
  const atual = memoria.get(chave);
  if (atual && Date.now() - atual.em < ttl) return Promise.resolve(atual.valor as T);
  const jaVoando = emVoo.get(chave);
  if (jaVoando) return jaVoando as Promise<T>;
  const p = fn()
    .then((valor) => {
      memoria.set(chave, { valor, em: Date.now() });
      return valor;
    })
    .finally(() => emVoo.delete(chave));
  emVoo.set(chave, p);
  return p as Promise<T>;
}

export type EstadoDados = "carregando" | "atualizando" | "pronto" | "erro";

/**
 * Hook SWR simples:
 *  1. mostra imediatamente o que está em cache;
 *  2. revalida em segundo plano;
 *  3. ignora respostas obsoletas (troca rápida de contexto).
 */
export function useDados<T>(
  chave: string,
  fn: () => Promise<T>,
  inicial: T,
  ttl = 60_000,
): { dados: T; estado: EstadoDados; recarregar: () => void } {
  const cacheado = valorEmCache<T>(chave);
  const [dados, setDados] = useState<T>(cacheado ?? inicial);
  const [estado, setEstado] = useState<EstadoDados>(cacheado ? "atualizando" : "carregando");
  const geracao = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const rodar = useCallback(
    (forcar: boolean) => {
      const minha = ++geracao.current;
      const disponivel = valorEmCache<T>(chave);
      if (disponivel !== undefined) {
        setDados(disponivel);
        setEstado("atualizando");
      } else {
        setEstado("carregando");
      }
      if (forcar) invalidarCache(chave);
      buscarComCache<T>(chave, () => fnRef.current(), ttl)
        .then((v) => {
          // resposta obsoleta: o usuário já mudou de contexto
          if (minha !== geracao.current) return;
          setDados(v);
          setEstado("pronto");
        })
        .catch(() => {
          if (minha !== geracao.current) return;
          setEstado(valorEmCache<T>(chave) === undefined ? "erro" : "pronto");
        });
    },
    [chave, ttl],
  );

  useEffect(() => {
    rodar(false);
  }, [rodar]);

  return { dados, estado, recarregar: () => rodar(true) };
}
