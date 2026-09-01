/**
 * POST /api/public/sgi-sync — recebe a leitura da tela do SGI feita pelo
 * bookmarklet, na sessão que o próprio usuário abriu manualmente.
 *
 * Segurança: token dedicado (hash em banco, comparação em tempo constante),
 * payload validado e limitado, rate limit por token, gravação restrita à
 * tabela `sgi_alocacoes`. Nenhum dado próprio do ROCCO é tocado e nenhuma
 * requisição é feita ao SGI.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { extrairSku, normalizarSku } from "@/lib/sku";

const MAX_ITENS = 20000;
const MAX_BYTES = 6 * 1024 * 1024;
const INTERVALO_MIN_MS = 5000;
const VERSAO = "1.0.0";

const Item = z
  .object({
    codigo: z.string().min(1).max(40),
    descricao: z.string().max(300).optional(),
    endereco: z.string().max(120).optional(),
    rua: z.string().max(40).optional(),
    rack: z.string().max(40).optional(),
    nivel: z.string().max(40).optional(),
    posicao: z.string().max(40).optional(),
    situacao: z.string().max(60).optional(),
    quantidade: z.string().max(30).optional(),
  })
  .strict();

const Payload = z
  .object({
    versao: z.string().max(20).optional(),
    cabecalhos: z.array(z.string().max(80)).max(60).optional(),
    itens: z.array(Item).min(1).max(MAX_ITENS),
  })
  .strict();

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
  });

async function sha256(v: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const iguais = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

const numero = (v?: string) => {
  if (!v) return null;
  const n = Number(v.replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const enderecoDe = (i: z.infer<typeof Item>) =>
  (i.endereco ?? [i.rua, i.rack, i.nivel, i.posicao].filter(Boolean).join("-")).trim();

export const Route = createFileRoute("/api/public/sgi-sync")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        const inicio = Date.now();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const auth = request.headers.get("authorization") ?? "";
        const bruto = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
        if (!bruto) return json({ success: false, error: "Token ausente." }, 401);

        const hash = await sha256(bruto);
        const { data: tokens } = await supabaseAdmin
          .from("sgi_sync_tokens")
          .select("id, token_hash, ativo")
          .eq("ativo", true);
        const token = (tokens ?? []).find((t) => iguais(t.token_hash, hash));
        if (!token) return json({ success: false, error: "Token inválido ou revogado." }, 401);

        // rate limit simples por token
        const { data: ultima } = await supabaseAdmin
          .from("sgi_sync_execucoes")
          .select("created_at")
          .eq("token_id", token.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (ultima && Date.now() - new Date(ultima.created_at).getTime() < INTERVALO_MIN_MS)
          return json({ success: false, error: "Aguarde alguns segundos e tente novamente." }, 429);

        const texto = await request.text();
        if (texto.length > MAX_BYTES)
          return json({ success: false, error: "Payload muito grande." }, 413);

        let payload: z.infer<typeof Payload>;
        try {
          payload = Payload.parse(JSON.parse(texto));
        } catch {
          return json({ success: false, error: "Payload inválido." }, 400);
        }

        const dispositivo = (request.headers.get("user-agent") ?? "").slice(0, 200);
        const agora = new Date().toISOString();
        let ignorados = 0;
        const linhas = new Map<string, Record<string, unknown>>();

        for (const i of payload.itens) {
          const digitos = i.codigo.replace(/\D/g, "");
          const sku = digitos.length >= 6 ? (extrairSku(digitos) ?? "") : normalizarSku(digitos);
          if (!/^\d{5}$/.test(sku)) {
            ignorados++;
            continue;
          }
          const endereco = enderecoDe(i);
          const campos: Record<string, string> = {};
          for (const [k, v] of Object.entries(i)) if (v) campos[k] = String(v);
          linhas.set(`${sku}|${endereco}`, {
            sku,
            codigo_completo: digitos,
            descricao: i.descricao ?? "",
            endereco,
            rua: i.rua ?? null,
            rack: i.rack ?? null,
            nivel: i.nivel ?? null,
            posicao: i.posicao ?? null,
            situacao: i.situacao ?? null,
            quantidade: numero(i.quantidade),
            payload: campos,
            sincronizado_em: agora,
          });
        }

        const registros = [...linhas.values()];
        const skus = [...new Set(registros.map((r) => r["sku"] as string))];
        const existentes = new Set<string>();
        for (let i = 0; i < skus.length; i += 500) {
          const { data } = await supabaseAdmin
            .from("sgi_alocacoes")
            .select("sku, endereco")
            .in("sku", skus.slice(i, i + 500));
          for (const e of data ?? []) existentes.add(`${e.sku}|${e.endereco}`);
        }
        const novos = [...linhas.keys()].filter((k) => !existentes.has(k)).length;

        let erros = 0;
        let mensagem = "";
        for (let i = 0; i < registros.length; i += 500) {
          const { error } = await supabaseAdmin
            .from("sgi_alocacoes")
            .upsert(registros.slice(i, i + 500) as never, { onConflict: "sku,endereco" });
          if (error) {
            erros += Math.min(500, registros.length - i);
            mensagem = error.message.slice(0, 300);
          }
        }

        const resultado = {
          success: erros === 0,
          recebidos: payload.itens.length,
          importados: erros ? 0 : novos,
          atualizados: erros ? 0 : registros.length - novos,
          ignorados,
          erros,
          sincronizado_em: agora,
        };

        await supabaseAdmin.from("sgi_sync_execucoes").insert({
          token_id: token.id,
          status: erros ? "erro" : "concluido",
          recebidos: resultado.recebidos,
          importados: resultado.importados,
          atualizados: resultado.atualizados,
          ignorados,
          erros,
          duracao_ms: Date.now() - inicio,
          mensagem,
          versao: payload.versao ?? VERSAO,
          dispositivo,
        });
        await supabaseAdmin
          .from("sgi_sync_tokens")
          .update({ ultimo_uso_em: agora })
          .eq("id", token.id);

        return json(resultado, erros ? 500 : 200);
      },
    },
  },
});
