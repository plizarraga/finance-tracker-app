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

type Row = Record<string, unknown>;
const rowsOf = async (table: string) =>
  (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`).all<Row>()).results;

/** Deja la base como estaba antes de la migración que se llama así, con datos, y devuelve sus filas. */
const prepareBefore = async (name: string) => {
  const index = env.TEST_MIGRATIONS.findIndex((migration) => migration.name.includes(name));
  if (index < 1) throw new Error(`No hay una migración anterior a «${name}»`);
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, index));
  await env.DB.batch(ROWS.map((sql) => env.DB.prepare(sql)));
  return { movements: await rowsOf("movements"), accounts: await rowsOf("accounts") };
};

test.each([
  [
    "templates",
    { template_id: null, template_due_date: null, statement_date: null, assistant_id: null },
  ],
  ["cards_and_closings", { statement_date: null, assistant_id: null }],
  ["assistants", { assistant_id: null }],
  ["notifications", {}],
  ["assistant_token_lifecycle", {}],
])(
  "la migración %s se aplica sobre una base con datos y no los cambia",
  async (name, newColumns) => {
    const { movements, accounts } = await prepareBefore(name);

    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

    expect(movements).toHaveLength(2);
    expect(await rowsOf("movements")).toEqual(movements.map((m) => ({ ...m, ...newColumns })));
    expect(await rowsOf("accounts")).toEqual(accounts.map((a) => ({ ...a, statement_day: null })));
  },
);

test("los asistentes que ya existían conservan su token y se quedan sin fecha de caducidad", async () => {
  await prepareBefore("assistant_token_lifecycle");
  await env.DB.prepare(
    `INSERT INTO assistants (user_id, id, name, token_hash, can_record, time_zone, created_at, updated_at)
     VALUES ('u', 's', 'Claude', 'huella', 1, 'America/Hermosillo', 0, 0)`,
  ).run();
  const [before] = await rowsOf("assistants");

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

  expect(await rowsOf("assistants")).toEqual([
    { ...before, token_version: 1, expires_in_days: null, expires_at: null, deleted_at: null },
  ]);
});
