/**
 * Autenticação e perfil do usuário.
 *
 * O banco central é a fonte oficial: `profiles.status` define se o usuário
 * está aprovado (`ativo`) ou aguardando liberação (`pendente`), e
 * `user_roles` define o papel (`admin` | `user`).
 */
import { create } from "zustand";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

export type Perfil = {
  id: string;
  nome: string;
  email: string;
  status: string;
  avatar_config?: Record<string, unknown> | null;
  colaborador_nome?: string | null;
  ultimo_acesso: string | null;
  aprovado_em: string | null;
  created_at: string;
};

type AuthState = {
  carregando: boolean;
  usuario: User | null;
  perfil: Perfil | null;
  admin: boolean;
  iniciar: () => void;
  recarregarPerfil: () => Promise<void>;
  sair: () => Promise<void>;
};

let iniciado = false;

export const useAuth = create<AuthState>((set, get) => ({
  carregando: true,
  usuario: null,
  perfil: null,
  admin: false,

  iniciar: () => {
    if (iniciado || typeof window === "undefined") return;
    iniciado = true;

    supabase.auth.onAuthStateChange((_evento, session) => {
      set({ usuario: session?.user ?? null });
      if (session?.user) {
        setTimeout(() => void get().recarregarPerfil(), 0);
      } else {
        set({ perfil: null, admin: false, carregando: false });
      }
    });

    void supabase.auth.getSession().then(async ({ data }) => {
      set({ usuario: data.session?.user ?? null });
      if (data.session?.user) await get().recarregarPerfil();
      else set({ carregando: false });
    });
  },

  recarregarPerfil: async () => {
    const { data: sessao } = await supabase.auth.getSession();
    const user = sessao.session?.user;
    if (!user) {
      set({ perfil: null, admin: false, carregando: false, usuario: null });
      return;
    }
    const [{ data: perfil }, { data: papeis }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);
    const admin = (papeis ?? []).some((p) => p.role === "admin");
    set({ perfil: (perfil as Perfil | null) ?? null, admin, carregando: false });
    if (perfil?.status === "ativo") void supabase.rpc("registrar_acesso");
  },

  sair: async () => {
    await supabase.auth.signOut();
    set({ usuario: null, perfil: null, admin: false, carregando: false });
  },
}));

export const aprovado = (s: { perfil: Perfil | null }) => s.perfil?.status === "ativo";
