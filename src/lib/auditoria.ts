/**
 * Auditoria append-only.
 *
 * Nunca bloqueia a operação: o registro é enviado em segundo plano e falhas
 * de rede apenas são ignoradas (a bipagem não pode esperar a internet).
 */
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./auth";

export type TipoAuditoria =
  | "enderecamento"
  | "remocao"
  | "reversao"
  | "importacao"
  | "porta_palete"
  | "administracao"
  | "exportacao";

export type EventoAuditoria = {
  tipo: TipoAuditoria;
  acao: string;
  sku?: string | null;
  de?: string | null;
  para?: string | null;
  detalhes?: Record<string, unknown>;
  reverteId?: string | null;
};

/** Registra vários eventos em lote, evitando milhares de requisições numa importação. */
export function registrarAuditorias(eventos: EventoAuditoria[]) {
  if (typeof window === "undefined" || !eventos.length) return;
  const { usuario, perfil } = useAuth.getState();
  if (!usuario) return;
  const usuarioNome = perfil?.nome || perfil?.email || usuario.email || "";
  const registros = eventos.map((e) => ({
    user_id: usuario.id,
    usuario_nome: usuarioNome,
    tipo: e.tipo,
    acao: e.acao,
    sku: e.sku ?? null,
    de_valor: e.de ?? null,
    para_valor: e.para ?? null,
    detalhes: (e.detalhes ?? {}) as never,
    reverte_id: e.reverteId ?? null,
  }));
  for (let inicio = 0; inicio < registros.length; inicio += 500) {
    void supabase
      .from("historico")
      .insert(registros.slice(inicio, inicio + 500) as never)
      .then(({ error }) => {
        if (error) console.warn("[auditoria em lote]", error.message);
      });
  }
}

export function registrarAuditoria(e: EventoAuditoria) {
  registrarAuditorias([e]);
}
