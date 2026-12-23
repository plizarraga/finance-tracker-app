import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";

/** Lo mínimo de una persona con dos movimientos, con las columnas que había antes de cada migración. */
const ROWS = [
  `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
   VALUES ('u', 'Ana', 'ana@example.com', 1, 0, 0)`,
  `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
     earns_yield, sort_order, created_at, updated_at)
   VALUES ('u', 'a', 'Tarjeta', 'tarjeta', 'credit', -100, '2026-01-01', 0, 0, 0, 0)`,
  `INSERT INTO categories (user_id, id, name, name_search, kind, essential, created_at, updated_at)
   VALUES ('u', 'c', 'Comida', 'comida', 'expense', 0, 0, 0)`,
  ...[1, 2].map(
    (n) => `INSERT INTO movements (user_id, id, type, date, cents, account_id, category_id, name,
       note, search, source, created_at, updated_at)
     VALUES ('u', '${n}', 'expense', '2026-02-0${n}', ${n}, 'a', 'c', 'Uno', '', ' uno', 'app', 0, 0)`,
  ),
];

test.each([
  ["templates", { template_id: null, template_due_date: null, statement_date: null }, {}],
  ["cards_and_closings", { statement_date: null }, { statement_day: null }],
])(
  "la migración %s se aplica sobre una base con datos y no los cambia",
  async (name, movementColumns, accountColumns) => {
    await reset();
    const index = env.TEST_MIGRATIONS.findIndex((migration) => migration.name.includes(name));
    expect(index).toBeGreaterThan(0);
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, index));
    await env.DB.batch(ROWS.map((sql) => env.DB.prepare(sql)));
    const rows = async (table: string) =>
      (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results;
    const movements = await rows("movements");
    const accounts = await rows("accounts");

    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    expect(movements).toHaveLength(2);
    expect(await rows("movements")).toEqual(movements.map((m) => ({ ...m, ...movementColumns })));
    expect(await rows("accounts")).toEqual(
      accounts.map((a) => ({ ...a, statement_day: null, ...accountColumns })),
    );
  },
);
