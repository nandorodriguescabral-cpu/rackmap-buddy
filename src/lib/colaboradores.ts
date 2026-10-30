/**
 * Lista fixa de colaboradores do sistema (independente da planilha).
 *
 * O responsável por uma alteração é SEMPRE escolhido manualmente nesta lista —
 * a conta logada nunca é usada automaticamente.
 */
export const COLABORADORES = [
  "Fernando",
  "André",
  "Vinícius",
  "João",
  "Eduarda",
  "Edyane",
  "Pamela",
  "Jenifer",
  "Vitória",
  "Malu",
  "Gislaine",
  "Leticia",
] as const;

export type Colaborador = (typeof COLABORADORES)[number];
