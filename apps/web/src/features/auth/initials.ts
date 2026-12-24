/** La primera letra de la primera y de la última palabra del nombre. Vacía si no tiene ninguna letra. */
export function initialsOf(name: string): string {
  // NFC: una tilde escrita aparte de su letra se perdería.
  const words = name.normalize("NFC").split(/\s+/);
  const letters = words.flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []);
  const [first = "", ...rest] = letters;
  return (first + (rest.at(-1) ?? "")).toLocaleUpperCase("es");
}
