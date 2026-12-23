/**
 * Solo letras y números: en minúsculas, sin acentos y con un espacio entre palabras. La puntuación y los
 * símbolos separan, salvo el apóstrofo: «McDonald's» se busca como «mcdonalds». Lo que se guarda y lo que
 * se busca pasan por aquí.
 */
export const normalizeText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\p{M}'’´`]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Las palabras de una búsqueda, ya normalizadas y sin repetir. */
export const searchWords = (query: string): string[] => [
  ...new Set(normalizeText(query).split(" ").filter(Boolean)),
];
