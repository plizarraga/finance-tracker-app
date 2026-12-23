/** Minúsculas, sin acentos y con un solo espacio entre palabras. Lo que se guarda y lo que se busca pasan por aquí. */
export const normalizeText = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Las palabras de una búsqueda, ya normalizadas y sin repetir. */
export const searchWords = (query: string): string[] => [
  ...new Set(normalizeText(query).split(" ").filter(Boolean)),
];
