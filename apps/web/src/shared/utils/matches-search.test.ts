import { expect, test } from "vite-plus/test";
import { matchesSearch } from "./matches-search.ts";

test("cada palabra inicia una del nombre, sin importar acentos, mayúsculas ni orden", () => {
  const name = "Recarga del teléfono";
  expect(matchesSearch(name, "TELEFONO rec")).toBe(true);
  expect(matchesSearch(name, "telefono luz")).toBe(false);
  expect(matchesSearch(name, "fono")).toBe(false);
  expect(matchesSearch(name, "  ")).toBe(true);
});
