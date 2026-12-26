import type { D1Database } from "@cloudflare/workers-types";
import { addDays, type MovementListQuery, type MovementTotalsQuery, normalizeText } from "contract";
import { findAccounts } from "../src/features/accounts/accounts.repository.ts";
import { findMovements, sumMovements } from "../src/features/movements/movements.repository.ts";
import { createMovement } from "../src/features/movements/movements.service.ts";
import { importMovements } from "../src/features/movements/test/import-movements.ts";
import type { ImportedMovement } from "../src/features/movements/test/imported-movement.factory.ts";
import { explain, recordQueries } from "../src/test/record-queries.ts";
import { withMemoryD1 } from "./memory-d1.ts";

// Mide las consultas de movimientos, y registrar uno, con datos inventados, en una D1 local que vive solo en memoria.
const TOTAL = 50_000;
const FIRST_DAY = "2012-01-01";
const DAYS = 15 * 365;
const RUNS = 7;

const WORDS = ["pan", "café", "gasolina", "renta", "cine", "farmacia", "súper", "regalo", "taxi"];
const ACCOUNTS = Array.from({ length: 12 }, (_, i) => `cuenta-${i}`);
const CATEGORIES = Array.from({ length: 30 }, (_, i) => `categoria-${i}`);
const INCOME_CATEGORIES = 5;

async function prepare(db: D1Database, userId: string) {
  await db.batch([
    ...ACCOUNTS.map((id, i) =>
      db
        .prepare(
          `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
             earns_yield, sort_order, created_at, updated_at)
           VALUES (?1, ?2, ?2, ?3, 'checking', 0, ?4, 0, ?5, 0, 0)`,
        )
        .bind(userId, id, normalizeText(id), FIRST_DAY, i),
    ),
    ...CATEGORIES.map((id, i) =>
      db
        .prepare(
          `INSERT INTO categories (user_id, id, name, name_search, kind, essential, created_at, updated_at)
           VALUES (?1, ?2, ?2, ?3, ?4, 0, 0, 0)`,
        )
        .bind(userId, id, normalizeText(id), i < INCOME_CATEGORIES ? "income" : "expense"),
    ),
  ]);
  await importMovements(
    db,
    userId,
    Array.from({ length: TOTAL }, (_, i) => movement(i)),
  );
}

/** 80 % gastos, 8 % ingresos, 10 % transferencias y 2 % ajustes, repartidos en 15 años. */
function movement(i: number): ImportedMovement {
  const at = <T>(items: T[], n: number) => items[n % items.length] as T;
  const accountId = at(ACCOUNTS, i * 7);
  const base = {
    date: addDays(FIRST_DAY, Math.floor((i / TOTAL) * DAYS)),
    cents: 1 + ((i * 7_919) % 250_000),
    accountId,
    name: `${at(WORDS, i)} ${at(WORDS, i * 5 + 1)}`,
    note: i % 4 ? "" : `nota inventada ${i}`,
  };
  const kind = i % 50;
  if (kind < 40) {
    return { ...base, type: "expense", categoryId: at(CATEGORIES.slice(INCOME_CATEGORIES), i * 3) };
  }
  if (kind < 44) {
    return { ...base, type: "income", categoryId: at(CATEGORIES.slice(0, INCOME_CATEGORIES), i) };
  }
  if (kind < 49) return { ...base, type: "transfer", toAccountId: at(ACCOUNTS, i * 7 + 1) };
  return { ...base, type: "adjustment" };
}

const totals = (query: Partial<MovementTotalsQuery>) => (db: D1Database, userId: string) =>
  sumMovements(db, userId, { groupBy: "none", ...query });
const list = (query: Partial<MovementListQuery>) => (db: D1Database, userId: string) =>
  findMovements(db, userId, { limit: 50, ...query });

const month = { from: "2026-03-01", to: "2026-03-31" };
const year = { from: "2026-01-01", to: "2026-12-31" };

/** Lo que hace la app al registrar; va al final porque es lo único que escribe. */
const register = (db: D1Database, userId: string) =>
  createMovement(db, userId, {
    type: "expense",
    date: "2026-03-10",
    cents: 12_345,
    accountId: "cuenta-3",
    categoryId: "categoria-9",
    name: "Nuevo",
    note: "",
  });

const CASES: [name: string, run: (db: D1Database, userId: string) => Promise<unknown>][] = [
  ["Sumatoria de un mes", totals(month)],
  ["Sumatoria de un año", totals(year)],
  ["Sumatoria de toda la historia", totals({})],
  ["Mes, por categoría", totals({ ...month, groupBy: "category" })],
  ["Año, por mes", totals({ ...year, groupBy: "month" })],
  ["Año, por cuenta", totals({ ...year, groupBy: "account" })],
  ["Historia, por mes", totals({ groupBy: "month" })],
  ["Historia, por categoría", totals({ groupBy: "category" })],
  ["Historia, por cuenta", totals({ groupBy: "account" })],
  ["Historia, gastos con «pan cafe»", totals({ type: "expense", q: "pan cafe" })],
  ["Historia, «pan cafe» por mes", totals({ q: "pan cafe", groupBy: "month" })],
  ["Historia de una cuenta", totals({ accountId: "cuenta-3" })],
  ["Historia de una categoría, por mes", totals({ categoryId: "categoria-9", groupBy: "month" })],
  ["Primera página", list({})],
  ["Página a mitad de la historia", list({ cursor: "2019-06-01,0,x" })],
  ["Primera página, solo ajustes", list({ type: "adjustment" })],
  ["Primera página de una cuenta", list({ accountId: "cuenta-3" })],
  ["Primera página de una categoría", list({ categoryId: "categoria-9" })],
  ["Lista, búsqueda sin resultados", list({ q: "inexistente" })],
  ["Saldos de todas las cuentas", findAccounts],
  ["Registrar un movimiento", register],
];

await withMemoryD1(async (memory, userId) => {
  const start = performance.now();
  await prepare(memory, userId);
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`${TOTAL} movimientos en ${seconds} s. Mediana de ${RUNS} corridas:\n`);
  for (const [name, run] of CASES) {
    const { db, queries } = recordQueries(memory);
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const from = performance.now();
      await run(db, userId);
      times.push(performance.now() - from);
    }
    const median = times.toSorted((a, b) => a - b)[Math.floor(RUNS / 2)] ?? 0;
    console.log(`${median.toFixed(1).padStart(7)} ms  ${name}`);
    for (const [sql, values] of queries) {
      for (const step of await explain(memory, sql, values))
        console.log(`${" ".repeat(12)}${step}`);
    }
  }
});
