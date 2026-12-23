import { normalizeText, searchWords } from "contract";

/** Cada palabra buscada inicia una del nombre, igual que al buscar movimientos: «ia» no encuentra «Farmacia». */
export function matchesSearch(name: string, text: string): boolean {
  const normalized = ` ${normalizeText(name)}`;
  return searchWords(text).every((word) => normalized.includes(` ${word}`));
}
