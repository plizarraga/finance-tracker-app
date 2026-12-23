import { expect, test } from "vite-plus/test";
import { matchesSearch } from "./matches-search.ts";

test.each([
  ["encuentra", "TELEFONO rec", true],
  ["no encuentra", "telefono luz", false],
  ["no encuentra", "fono", false],
  ["encuentra", "  ", true],
])(
  "cada palabra inicia una del nombre, sin importar acentos, mayúsculas ni orden: %s «%s»",
  (_result, typed, expected) => {
    const matches = matchesSearch("Recarga del teléfono", typed);

    expect(matches).toBe(expected);
  },
);
