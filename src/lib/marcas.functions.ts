import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Entrada = {
  itens: { sku: string; descricao: string }[];
  marcas: { nome: string; selo: string }[];
};

export type ResultadoIA = { sku: string; marca: string; confianca: "alta" | "media" | "baixa" };

/**
 * Classificação auxiliar por IA. Envia SOMENTE SKU + descrição.
 * Nunca altera endereçamento: apenas sugere a marca.
 */
export const classificarMarcasIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: Entrada) => ({
    itens: (input.itens ?? []).slice(0, 60).map((i) => ({
      sku: String(i.sku).slice(0, 20),
      descricao: String(i.descricao ?? "").slice(0, 160),
    })),
    marcas: (input.marcas ?? []).slice(0, 30),
  }))
  .handler(async ({ data }): Promise<{ resultados: ResultadoIA[] }> => {
    const chave = process.env["LOVABLE_API_KEY"];
    if (!chave || !data.itens.length) return { resultados: [] };

    const lista = data.marcas.map((m) => `${m.nome} (${m.selo})`).join(", ");
    const produtos = data.itens.map((i) => `${i.sku}: ${i.descricao}`).join("\n");

    const resposta = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "Você identifica a marca/linha de produtos de perfumaria e cosméticos brasileiros. " +
              `Marcas possíveis: ${lista}. Responda APENAS com JSON no formato ` +
              '{"resultados":[{"sku":"12345","marca":"Eudora","confianca":"alta"}]}. ' +
              "Omita o item quando não tiver certeza razoável. Nunca invente marcas fora da lista.",
          },
          { role: "user", content: produtos },
        ],
      }),
    });
    if (!resposta.ok) return { resultados: [] };
    const json = (await resposta.json()) as { choices?: { message?: { content?: string } }[] };
    const texto = json.choices?.[0]?.message?.content ?? "";
    const bruto = texto.match(/\{[\s\S]*\}/)?.[0];
    if (!bruto) return { resultados: [] };
    try {
      const parsed = JSON.parse(bruto) as { resultados?: ResultadoIA[] };
      return { resultados: parsed.resultados ?? [] };
    } catch {
      return { resultados: [] };
    }
  });
