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
  ["profile_photo", {}],
  ["audit_log", {}],
  ["passkeys", {}],
  ["movements_order", {}],
  ["minimum_payment", {}],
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

/** Un asistente conectado y otro desconectado, con un cambio hecho por el primero. */
const ASSISTANT_ROWS = [
  ...["NULL", "5"].map(
    (revokedAt, n) => `INSERT INTO assistants (user_id, id, name, token_hash, can_record, time_zone,
       revoked_at, created_at, updated_at)
     VALUES ('u', 's${n}', 'Claude', 'huella-${n}', 1, 'America/Hermosillo', ${revokedAt}, 0, 0)`,
  ),
  "UPDATE movements SET assistant_id = 's0' WHERE id = '1'",
  `INSERT INTO assistant_changes (user_id, id, assistant_id, request_key, request, action,
     movement_id, after_state, created_at)
   VALUES ('u', 'h', 's0', 'llave', '{}', 'create', '1', '{}', 0)`,
];

/** Con todas las migraciones, sobre una base que ya tenía asistentes. Devuelve lo que había antes. */
async function migrateWithAssistants() {
  await prepareBefore("assistant_token_lifecycle");
  await env.DB.batch(ASSISTANT_ROWS.map((sql) => env.DB.prepare(sql)));
  const before = {
    assistants: await rowsOf("assistants"),
    changes: await rowsOf("assistant_changes"),
    movements: await rowsOf("movements"),
  };
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  return before;
}

test("los asistentes que ya existían conservan su token y se quedan sin fecha de caducidad", async () => {
  const { assistants } = await migrateWithAssistants();

  const added = { token_version: 1, expires_in_days: null, expires_at: null, deleted_at: null };
  expect(assistants).toHaveLength(2);
  expect(await rowsOf("assistants")).toEqual(assistants.map((one) => ({ ...one, ...added })));
});

test("lo que ya habían hecho los asistentes sigue igual tras agregar el ciclo de vida del token", async () => {
  const { changes, movements } = await migrateWithAssistants();

  expect(changes).toMatchObject([{ assistant_id: "s0", movement_id: "1" }]);
  expect(await rowsOf("assistant_changes")).toEqual(changes);
  expect(await rowsOf("movements")).toEqual(movements);
});

test.each([
  ["un plazo sin fecha", "s0", "expires_in_days = 90", "assistants_expiry"],
  ["una fecha sin plazo", "s0", "expires_at = 9", "assistants_expiry"],
  ["uno eliminado que sigue conectado", "s0", "deleted_at = 9", "assistants_deleted"],
  ["reconectar uno eliminado", "s1", "deleted_at = 9, revoked_at = NULL", "assistants_deleted"],
])("la base rechaza %s", async (_case, id, change, constraint) => {
  await migrateWithAssistants();

  const update = env.DB.prepare(`UPDATE assistants SET ${change} WHERE id = ?`).bind(id).run();

  await expect(update).rejects.toThrow(`CHECK constraint failed: ${constraint}`);
});

test.each([
  ["un plazo con su fecha", "s0", "expires_in_days = 90, expires_at = 9"],
  ["eliminar uno desconectado", "s1", "deleted_at = 9"],
])("la base acepta %s", async (_case, id, change) => {
  await migrateWithAssistants();

  const update = env.DB.prepare(`UPDATE assistants SET ${change} WHERE id = ?`).bind(id).run();

  await expect(update).resolves.toMatchObject({ success: true });
});

/** Con todas las migraciones, sobre una base que ya tenía dos cortes comparados. Devuelve lo que había antes. */
async function migrateWithStatements() {
  await prepareBefore("minimum_payment");
  await env.DB.batch(
    [
      ["2026-02-12", 845_000, "2026-03-04"],
      ["2026-03-12", -500, "2026-04-01"],
    ].map((values) =>
      env.DB.prepare(
        `INSERT INTO card_statements (user_id, account_id, statement_date, bank_cents, due_date,
           created_at, updated_at) VALUES ('u', 'a', ?, ?, ?, 7, 8)`,
      ).bind(...values),
    ),
  );
  const before = await statementRows();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  return before;
}
const statementRows = async () =>
  (await env.DB.prepare("SELECT * FROM card_statements ORDER BY statement_date").all<Row>())
    .results;

test("los cortes ya comparados se conservan y se quedan sin pago mínimo", async () => {
  const before = await migrateWithStatements();

  expect(before).toHaveLength(2);
  expect(await statementRows()).toEqual(before.map((row) => ({ ...row, minimum_cents: null })));
});

test.each([
  ["uno de cero", "2026-02-12", "0"],
  ["uno mayor que lo que pide el banco", "2026-02-12", "845001"],
  ["uno con saldo a favor", "2026-03-12", "1"],
  ["uno con decimales", "2026-02-12", "1.5"],
])("la base rechaza un pago mínimo: %s", async (_case, date, minimum) => {
  await migrateWithStatements();

  const update = env.DB.prepare(
    `UPDATE card_statements SET minimum_cents = ${minimum} WHERE statement_date = ?`,
  )
    .bind(date)
    .run();

  await expect(update).rejects.toThrow("CHECK constraint failed: card_statements_minimum_cents");
});

/** Una fila en cada tabla que ganó fechas, escrita como lo hace el Worker de antes de agregarlas. */
const UNDATED_ROWS = [
  "INSERT INTO rate_limit (id, key, count, last_request) VALUES ('r', 'cuenta', 1, 5)",
  "INSERT INTO notification_preferences (user_id) VALUES ('u')",
  `INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at)
   VALUES ('s', 'u', 'inventado', 0, 0, 0)`,
  `INSERT INTO push_devices (session_id, user_id, endpoint, p256dh, auth, time_zone, created_at, updated_at)
   VALUES ('s', 'u', 'https://push.example.com/1', 'p', 'a', 'America/Hermosillo', 0, 0)`,
  "INSERT INTO pending_notices (session_id, notice) VALUES ('s', 'templates')",
  "INSERT INTO profile_photos (user_id, jpeg) VALUES ('u', X'FFD8FF')",
];
const writeUndated = () => env.DB.batch(UNDATED_ROWS.map((sql) => env.DB.prepare(sql)));

/** Las fechas de esas filas, que nadie sabe. */
const UNKNOWN_DATES = {
  rate_limit: [{ created_at: null, count: 1 }],
  notification_preferences: [{ created_at: null, updated_at: null, templates: 1 }],
  pending_notices: [{ created_at: null, notice: "templates" }],
  profile_photos: [{ created_at: null, updated_at: null, user_id: "u" }],
};
const undatedRows = async () => {
  const tables = Object.keys(UNKNOWN_DATES);
  const results = await env.DB.batch(
    tables.map((table) => env.DB.prepare(`SELECT * FROM ${table}`)),
  );
  return Object.fromEntries(tables.map((table, i) => [table, results[i]?.results]));
};

test("lo que ya existía se queda sin fecha de creación, en vez de con una inventada", async () => {
  await prepareBefore("audit_log");
  await writeUndated();

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

  expect(await undatedRows()).toMatchObject(UNKNOWN_DATES);
});

test("el Worker de antes puede seguir escribiendo con la base ya migrada", async () => {
  await env.DB.prepare(ROWS[0] ?? "").run();

  await writeUndated();

  expect(await undatedRows()).toMatchObject(UNKNOWN_DATES);
});

test("toda tabla dice cuándo se creó cada fila", async () => {
  // `audit_drafts` siempre está vacía fuera de un `batch`; las demás no son de la app.
  const { results } = await env.DB.prepare(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT IN ('audit_drafts', 'd1_migrations')
       AND name NOT LIKE 'sqlite%' AND substr(name, 1, 3) <> '_cf'
       AND sql NOT LIKE '%created_at%'`,
  ).all();

  expect(results).toEqual([]);
});
