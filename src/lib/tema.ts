/**
 * Tema claro/escuro do aplicativo.
 * A preferência fica guardada no aparelho e é reaplicada ao abrir o sistema.
 */
export type Tema = "claro" | "escuro";

const CHAVE = "rocco.tema";

export function lerTema(): Tema {
  if (typeof localStorage === "undefined") return "claro";
  return localStorage.getItem(CHAVE) === "escuro" ? "escuro" : "claro";
}

export function aplicarTema(tema: Tema) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", tema === "escuro");
  document.documentElement.style.colorScheme = tema === "escuro" ? "dark" : "light";
}

export function salvarTema(tema: Tema) {
  try {
    localStorage.setItem(CHAVE, tema);
  } catch {
    /* armazenamento indisponível: mantém apenas na sessão */
  }
  aplicarTema(tema);
}
