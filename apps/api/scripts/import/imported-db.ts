import { env } from "cloudflare:workers";
import { findAccounts } from "../../src/features/accounts/accounts.repository.ts";
import { findMovements } from "../../src/features/movements/movements.repository.ts";
import type { TestClient } from "../../src/test/client.ts";
import { buildTemplateEntry } from "./import-config.factory.ts";
import { planOf } from "./plan-of.ts";
import { baseConfig, baseRows, source } from "./test-source.ts";
import { importData } from "./write.ts";

/** Lo que una importación escribe o debe respetar. */
const TABLES = [
  "accounts",
  "categories",
  "templates",
  "movements",
  "credit_limits",
  "card_statements",
  "closing_accounts",
  "month_closings",
] as const;
type Table = (typeof TABLES)[number];

export const TEMPLATE = buildTemplateEntry({ name: "Renta", cents: 8_000 });

/** Lo que se va a guardar de una exportación, con una plantilla. */
export const dataOf = (rows = baseRows(), config = baseConfig(), templates = [TEMPLATE]) =>
  planOf(source(rows, config, templates)).data;

/** Todo lo guardado, por tabla y en un orden fijo: así se compara la base entera. */
export async function dump() {
  const results = await env.DB.batch<Record<string, unknown>>(
    TABLES.map((table) => env.DB.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3`)),
  );
  return Object.fromEntries(TABLES.map((table, i) => [table, results[i]?.results ?? []])) as Record<
    Table,
    Record<string, unknown>[]
  >;
}

/** El id de lo importado con ese nombre. */
export async function idOf(table: "accounts" | "categories" | "movements", name: string) {
  const query = env.DB.prepare(`SELECT id FROM ${table} WHERE name = ?1`).bind(name);
  const id = await query.first<string>("id");
  if (!id) throw new Error(`No se importó «${name}» en ${table}`);
  return id;
}

/** Cambia la base sin pasar por la API. */
export const runInDb = (sql: string) => env.DB.prepare(sql).run();

/** La importación y lo que deja en la cuenta de una persona. */
export const importFor = ({ userId }: TestClient) => ({
  run: (data = dataOf(), db = env.DB) => importData(db, userId, data),
  balances: async () =>
    Object.fromEntries((await findAccounts(env.DB, userId)).map((a) => [a.name, a.balanceCents])),
  find: async (q: string) => (await findMovements(env.DB, userId, { limit: 100, q })).movements,
});
