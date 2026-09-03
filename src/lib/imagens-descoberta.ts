/**
 * Descoberta da imagem do produto SOB DEMANDA.
 *
 * Ordem de tentativa:
 *   1) navegador do usuário (consulta comum ao catálogo PÚBLICO da loja);
 *   2) servidor, quando o navegador é bloqueado por CORS/rede.
 *
 * Nada de login, área privada ou CAPTCHA. Falha nunca interrompe o ROCCO:
 * o produto continua aparecendo normalmente, apenas sem imagem.
 */
import { carregarRegrasMarca } from "./imagens-regras";
import { resolverImagem, type Alvo, type ResultadoResolucao } from "./imagens-resolver";
import { registrarResolucoes, resolverImagensServidor } from "./imagens.functions";

export type { Alvo } from "./imagens-resolver";

/** Resolve um único SKU e devolve o diagnóstico completo (sem lançar). */
export async function resolverSku(alvo: Alvo): Promise<ResultadoResolucao> {
  const regras = await carregarRegrasMarca();
  let resultado: ResultadoResolucao;
  try {
    resultado = await resolverImagem(alvo, regras);
  } catch (e) {
    resultado = {
      sku: alvo.sku,
      marca: alvo.marca ?? "",
      codigoMarca: "",
      nome: "",
      urlImagem: "",
      urlThumb: "",
      urlPagina: "",
      fonte: "",
      status: "erro",
      confianca: "baixa",
      erro: e instanceof Error ? e.message : "falha inesperada",
      duracaoMs: 0,
    };
  }

  // o navegador foi bloqueado (CORS/rede): tenta pelo servidor
  if (resultado.status !== "encontrada") {
    try {
      const r = await resolverImagensServidor({ data: { itens: [alvo] } });
      const doServidor = r.resultados?.[0];
      if (doServidor?.status === "encontrada") return doServidor;
      if (resultado.status === "erro" && doServidor) return doServidor;
    } catch {
      // sem servidor disponível: mantém o resultado do navegador
    }
  }

  if (resultado.status === "encontrada") {
    try {
      await registrarResolucoes({ data: { itens: [resultado] } });
    } catch {
      // offline ou sem permissão: o cache central fica como está
    }
  } else {
    try {
      await registrarResolucoes({ data: { itens: [resultado] } });
    } catch {
      /* idem */
    }
  }
  return resultado;
}

/**
 * Procura imagens para vários SKUs (em série, sem sobrecarregar as fontes).
 * Retorna quantas foram encontradas. Nunca lança.
 */
export async function descobrirNoNavegador(alvos: Alvo[]): Promise<number> {
  const validos = alvos.filter((a) => /^\d{5}$/.test(a.sku)).slice(0, 8);
  let encontradas = 0;
  for (const alvo of validos) {
    const r = await resolverSku(alvo);
    if (r.status === "encontrada") encontradas++;
  }
  return encontradas;
}
