import { expect, test } from "vite-plus/test";
import { describeExpiry } from "./expiry.ts";

const NOW = new Date(2026, 2, 10, 12).getTime();

test.each([
  ["Caducó el 10 mar 2025", "expired", new Date(2025, 2, 10, 12)],
  ["Caducó hoy", "expired", new Date(2026, 2, 10, 12)],
  ["Caduca hoy", "soon", new Date(2026, 2, 10, 12, 1)],
  ["Caduca mañana", "soon", new Date(2026, 2, 11, 0)],
  ["Caduca en 2 días", "soon", new Date(2026, 2, 12, 23)],
  ["Caduca en 7 días", "soon", new Date(2026, 2, 17, 23)],
  ["Caduca el 18 mar", "later", new Date(2026, 2, 18, 0)],
  ["Caduca el 10 mar 2027", "later", new Date(2027, 2, 10)],
])("«%s»", (text, state, expiresAt) => {
  const expiry = describeExpiry(expiresAt.getTime(), NOW);

  expect(expiry).toEqual({ state, text });
});

test("sin fecha, no caduca", () => {
  const expiry = describeExpiry(null, NOW);

  expect(expiry).toEqual({ state: "never", text: "No caduca" });
});
