import { describe, expect, it, mock } from "bun:test";
import { exigirAdminImagens } from "../src/lib/imagens.functions";

function clienteSimulado(resultado: { data: { role: string } | null; error: Error | null }) {
  const maybeSingle = mock(async () => resultado);
  const segundoEq = mock(() => ({ maybeSingle }));
  const primeiroEq = mock(() => ({ eq: segundoEq }));
  const select = mock(() => ({ eq: primeiroEq }));
  const from = mock(() => ({ select }));
  return { from, select, primeiroEq, segundoEq };
}

const userId = "00000000-0000-4000-8000-000000000001";

describe("autorização das imagens compartilhadas", () => {
  it("permite somente o papel administrativo confirmado no banco", async () => {
    const cliente = clienteSimulado({ data: { role: "admin" }, error: null });

    await expect(exigirAdminImagens({ supabase: { from: cliente.from } as never, userId })).resolves.toBeUndefined();
    expect(cliente.from).toHaveBeenCalledWith("user_roles");
    expect(cliente.select).toHaveBeenCalledWith("role");
    expect(cliente.primeiroEq).toHaveBeenCalledWith("user_id", userId);
    expect(cliente.segundoEq).toHaveBeenCalledWith("role", "admin");
  });

  it("bloqueia um usuário autenticado sem papel administrativo", async () => {
    const cliente = clienteSimulado({ data: null, error: null });

    await expect(exigirAdminImagens({ supabase: { from: cliente.from } as never, userId })).rejects.toThrow(
      "Somente administradores",
    );
  });

  it("bloqueia a gravação quando a validação do papel falha", async () => {
    const cliente = clienteSimulado({ data: null, error: new Error("falha simulada") });

    await expect(exigirAdminImagens({ supabase: { from: cliente.from } as never, userId })).rejects.toThrow(
      "Somente administradores",
    );
  });
});
