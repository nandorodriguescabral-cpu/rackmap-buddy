/**
 * Lista fixa de colaboradores do sistema (independente da planilha).
 *
 * O responsável por uma alteração é SEMPRE escolhido manualmente nesta lista —
 * a conta logada nunca é usada automaticamente.
 */
export const COLABORADORES = [
  "Fernando",
  "João",
  "André",
  "Vinícius",
  "Eduarda",
  "Edyane",
  "Gislaine",
  "Letícia",
  "Gabi",
  "Pamela",
  "Vitória",
  "Carol",
] as const;

export type Colaborador = (typeof COLABORADORES)[number];
