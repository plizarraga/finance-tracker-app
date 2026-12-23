import { expect, test } from "vite-plus/test";
import { describeExpiry } from "./expiry.ts";

const NOW = new Date(2026, 2, 10, 12).getTime();

test.each([
  [
    "de otro año, dice en qué fecha caducó",
    "expired",
    "Caducó el 10 mar 2025",
    new Date(2025, 2, 10, 12),
  ],
  ["en el instante exacto ya caducó", "expired", "Caducó hoy", new Date(2026, 2, 10, 12)],
  ["un minuto antes todavía sirve", "soon", "Caduca hoy", new Date(2026, 2, 10, 12, 1)],
  ["mañana cuenta por día, aunque falten horas", "soon", "Caduca mañana", new Date(2026, 2, 11, 0)],
  ["desde pasado mañana cuenta los días", "soon", "Caduca en 2 días", new Date(2026, 2, 12, 23)],
  ["a 7 días ya avisa", "soon", "Caduca en 7 días", new Date(2026, 2, 17, 23)],
  ["a 8 días solo dice la fecha", "later", "Caduca el 18 mar", new Date(2026, 2, 18, 0)],
  ["en otro año agrega el año", "later", "Caduca el 10 mar 2027", new Date(2027, 2, 10)],
])("%s", (_case, state, text, expiresAt) => {
  const expiry = describeExpiry(expiresAt.getTime(), NOW);

  expect(expiry).toEqual({ state, text });
});

test("sin fecha, no caduca", () => {
  const expiry = describeExpiry(null, NOW);

  expect(expiry).toEqual({ state: "never", text: "No caduca" });
});
