import type { MovementTotal } from "contract";

/** Una suma como la devuelve la API: por defecto, dos gastos sin agrupar. */
export const buildTotal = (change: Partial<MovementTotal> = {}): MovementTotal => ({
  type: "expense",
  key: null,
  toAccountId: null,
  cents: 30_000,
  count: 2,
  averageCents: 15_000,
  ...change,
});
