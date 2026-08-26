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

export function registrarAuditoria(e: EventoAuditoria) {
  if (typeof window === "undefined") return;
  const { usuario, perfil } = useAuth.getState();
  if (!usuario) return; // sem sessão o banco recusa o registro
  void supabase
    .from("historico")
    .insert({
      user_id: usuario.id,
      usuario_nome: perfil?.nome || perfil?.email || usuario.email || "",
      tipo: e.tipo,
      acao: e.acao,
      sku: e.sku ?? null,
      de_valor: e.de ?? null,
      para_valor: e.para ?? null,
      detalhes: (e.detalhes ?? {}) as never,
      reverte_id: e.reverteId ?? null,
    })
    .then(({ error }) => {
      if (error) console.warn("[auditoria]", error.message);
    });
}
