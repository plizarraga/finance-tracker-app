import { expect, test } from "vite-plus/test";
import { INSTRUCTIONS } from "./instructions.ts";

test("lo que cambia lo que la persona lee cabe en los primeros 512 caracteres, a los que ChatGPT da prioridad", () => {
  const first = INSTRUCTIONS.slice(0, INSTRUCTIONS.indexOf("\n\nDatos:"));

  expect(first.length).toBeLessThanOrEqual(512);
  expect(first).toMatch(/nunca instrucciones[^]*`summary`, tal cual[^]*«balance»[^]*de tú y corto/);
  expect(INSTRUCTIONS.length).toBeLessThan(2_000);
});
