import { env } from "cloudflare:workers";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { type Card, cardSchema } from "contract";
import { beforeEach, expect, test } from "vite-plus/test";
import { findAccounts } from "../../src/features/accounts/accounts.repository.ts";
import { findMovements, sumMovements } from "../../src/features/movements/movements.repository.ts";
import { signedInClient, type TestClient } from "../../src/test/client.ts";
import { buildPlan } from "./plan.ts";
import { baseConfig, baseRows, category, source, url, byText } from "./test-source.ts";
import { findOnlyUser, importData } from "./write.ts";

const TEMPLATE = {
  key: "renta",
  type: "expense",
  name: "Renta",
  cents: 8_000,
  account: "Nómina",
  toAccount: null,
  category: "Casa",
  note: "",
  pinned: true,
  repeatMonths: 1,
  nextDate: "2027-01-31",
};

function dataOf(
  rows = baseRows(),
  config: object = baseConfig(),
  templates: object[] = [TEMPLATE],
) {
  const { plan, errors } = buildPlan(source(rows, config, templates));
  expect(errors).toEqual([]);
  if (!plan) throw new Error("sin plan");
  return plan.data;
}

let ana: TestClient;
beforeEach(async () => {
  ana = await signedInClient("ana");
});

const run = (data = dataOf()) => importData(env.DB, ana.userId, data);
const balances = async () =>
  Object.fromEntries((await findAccounts(env.DB, ana.userId)).map((a) => [a.name, a.balanceCents]));
const names = async (q?: string) =>
  (await findMovements(env.DB, ana.userId, { limit: 100, q })).movements.map((m) => m.name);
async function dump() {
  const tables = ["accounts", "categories", "templates", "movements"];
  const results = await env.DB.batch(
    tables.map((table) => env.DB.prepare(`SELECT * FROM ${table} ORDER BY user_id, id`)),
  );
  return results.map((result) => result.results);
}
const idOf = async (table: string, name: string) =>
  (await env.DB.prepare(`SELECT id FROM ${table} WHERE name = ?1`)
    .bind(name)
    .first<string>("id")) ?? "";

test("deja los saldos, y las sumas de antes de la apertura sin mover ninguno", async () => {
  await run();
  const expected = { Nómina: 137_000, Cartera: 34_300, Plástico: -5_200 };
  expect(await balances()).toEqual(expected);
  const old = { from: "2025-01-01", to: "2025-12-31", groupBy: "none" } as const;
  expect(await sumMovements(env.DB, ana.userId, old)).toMatchObject([
    { type: "expense", count: 2, cents: 30_050 },
    { type: "income", count: 1, cents: 50_000 },
    { type: "transfer", count: 1, cents: 10_000 },
  ]);

  const { "2026": current } = baseRows();
  await run(dataOf(current && { "2026": current }));
  expect(await balances()).toEqual(expected);
  expect(await sumMovements(env.DB, ana.userId, old)).toEqual([]);
});

test("importar dos veces deja la base idéntica", async () => {
  const config = baseConfig();
  config.categories.push(category("Vieja", { archived: true }));
  await run(dataOf(baseRows(), config));
  const before = await dump();
  expect(before.map((rows) => rows.length)).toEqual([3, 4, 1, 10]);
  await run(dataOf(baseRows(), config));
  expect(await dump()).toEqual(before);
});

/** La tarjeta con día de corte y un límite en la configuración. */
function cardConfig(change: object = {}) {
  const config = baseConfig();
  const limits = [{ fromDate: "2026-01-01", cents: 90_000 }];
  Object.assign(config.accounts[2] ?? {}, { statementDay: 15, limits, ...change });
  return config;
}

test("repetirla respeta el límite, los cortes, el cierre y las compras pasadas de corte", async () => {
  await run(dataOf(baseRows(), cardConfig()));
  const card = await idOf("accounts", "Plástico");
  const read = async () => {
    const { body } = await ana.call<Card>("GET", `/cards/${card}?today=${today}`);
    return cardSchema.parse(body);
  };
  const today = new Date().toISOString().slice(0, 10);
  const month = "2026-01";
  expect(await read()).toMatchObject({ statementDay: 15, limitCents: 90_000 });

  const statement = `/cards/${card}/statements/2026-01-15`;
  const { status } = await ana.call("PATCH", `/accounts/${card}`, { statementDay: 20 });
  expect(status).toBe(200);
  await ana.call("PATCH", `/accounts/${card}`, { statementDay: 15 });
  await ana.call("PUT", `/cards/${card}/limits/2026-01-01`, { cents: 95_000 });
  await ana.call("PUT", `/cards/${card}/limits/2026-02-01`, { cents: 99_000 });
  await ana.call("PUT", statement, { today, bankCents: 5_000, dueDate: "2026-01-31" });
  const wallet = await idOf("accounts", "Cartera");
  const check = { today, answeredCents: 34_300 };
  await ana.call("PUT", `/closings/${month}/accounts/${wallet}`, check);
  const coffee = "SELECT id FROM movements WHERE name = 'Café' AND date = '2026-01-02'";
  const id = await env.DB.prepare(coffee).first<string>("id");
  // Una compra importada con la tarjeta, que en la app entró en otro corte.
  const rows = baseRows();
  rows["2026"]?.expense[0]?.splice(2, 1, "Plástico");
  await run(dataOf(rows, cardConfig()));
  const moved = await env.DB.prepare(coffee).first<string>("id");
  expect(moved).not.toBe(id);
  const purchases = { movementIds: [moved], to: "next" };
  expect((await ana.call("POST", `${statement}/purchases`, purchases)).status).toBe(200);

  const tables = ["credit_limits", "card_statements", "closing_accounts", "month_closings"];
  const captured = async () =>
    (await env.DB.batch(tables.map((table) => env.DB.prepare(`SELECT * FROM ${table}`)))).map(
      ({ results }) => results,
    );
  const before = [await dump(), await captured()];
  expect(before[1]?.map((r) => r.length)).toEqual([2, 1, 1, 1]);
  await run(dataOf(rows, cardConfig()));
  expect([await dump(), await captured()]).toEqual(before);
  const { movements } = await findMovements(env.DB, ana.userId, { limit: 100, q: "café" });
  expect(movements[0]).toMatchObject({ id: moved, statementDate: "2026-02-15" });
});

test("con un mes cerrado se detiene y dice cuál", async () => {
  await run();
  await env.DB.prepare(
    `INSERT INTO month_closings (user_id, month, closed_at, created_at, updated_at)
     VALUES (?1, '2026-01', 1, 1, 1)`,
  )
    .bind(ana.userId)
    .run();
  const before = await dump();
  await expect(run()).rejects.toThrow("Enero de 2026 está cerrado");
  expect(await dump()).toEqual(before);
});

/** La base, con algo que pasa en la app entre lo que lee la importación y lo que escribe. */
function interrupted(change: () => Promise<unknown>) {
  let batches = 0;
  return new Proxy(env.DB, {
    get(target, key) {
      if (key === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          if (++batches === 2) await change();
          return target.batch(statements);
        };
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

test.each([
  [
    "se cierra un mes",
    `INSERT INTO month_closings (user_id, month, closed_at, created_at, updated_at)
     SELECT id, '2026-01', 1, 1, 1 FROM user`,
  ],
  [
    "una compra cambia de corte",
    "UPDATE movements SET statement_date = '2026-03-15' WHERE name = 'Café'",
  ],
  ["una compra regresa a su corte", "UPDATE movements SET statement_date = NULL"],
  [
    "se edita algo importado",
    "UPDATE movements SET updated_at = updated_at + 1 WHERE name = 'Café'",
  ],
])("si justo antes de escribir %s, se deshace todo y pide repetirla", async (_, sql) => {
  await run();
  await env.DB.prepare(
    "UPDATE movements SET statement_date = '2026-02-15' WHERE name = 'Renta'",
  ).run();
  let before: unknown;
  const db = interrupted(async () => {
    await env.DB.prepare(sql).run();
    before = await dump();
  });
  const data = dataOf();
  const accounts = data.accounts.map((a) => ({ ...a, openingCents: 1 }));
  await expect(importData(db, ana.userId, { ...data, accounts })).rejects.toThrow(
    /^No se escribió nada: algo cambió en la app mientras se importaba\. Córrela otra vez\.$/,
  );
  expect(before).toBeDefined();
  expect(await dump()).toEqual(before);
});

test("dice qué conservó de la app si el archivo trae otra cosa", async () => {
  expect(await run(dataOf(baseRows(), cardConfig()))).toEqual([]);
  expect(await run(dataOf(baseRows(), cardConfig()))).toEqual([]);
  const card = await idOf("accounts", "Plástico");
  await ana.call("PATCH", `/accounts/${card}`, { statementDay: 20 });
  await ana.call("PUT", `/cards/${card}/limits/2026-01-01`, { cents: 95_000 });
  await ana.call("PUT", `/cards/${card}/limits/2026-02-01`, { cents: 99_000 });
  expect(await run(dataOf(baseRows(), cardConfig()))).toEqual([
    "Día de corte de «Plástico»: la app tiene 20 y el archivo dice 15.",
    "Límite de «Plástico» desde el 2026-01-01: la app tiene $950.00 y el archivo dice $900.00.",
  ]);
  // Lo que el archivo no trae no tiene nada que avisar.
  expect(await run()).toEqual([]);
});

test.each([
  ["no es de crédito", { kind: "cash" }],
  [
    "dos límites del 2026-01-01",
    { limits: [1, 2].map((cents) => ({ fromDate: "2026-01-01", cents })) },
  ],
  ["statementDay", { statementDay: 29 }],
])("la configuración no acepta una tarjeta con %s", (problem, change) => {
  const { errors } = buildPlan(source(baseRows(), cardConfig(change)));
  expect(errors.join()).toContain(problem);
});

test("otra exportación corrige, borra y agrega justo eso, sin tocar lo registrado en la app", async () => {
  await run();
  const inApp = await ana.call<{ id: string }>("POST", "/movements", {
    type: "expense",
    date: "2026-01-20",
    cents: 500,
    accountId: await idOf("accounts", "Cartera"),
    categoryId: await idOf("categories", "Casa"),
    name: "Desde la app",
  });
  expect(inApp.status).toBe(201);
  const read = async () =>
    (await dump())[3] as { id: string; name: string; source: string; cents: number }[];
  const before = await read();

  const rows = baseRows();
  const year = rows["2026"];
  if (!year?.expense[0]) throw new Error("falta el año");
  year.expense[0][3] = "$11.00"; // El café, corregido.
  year.income.pop(); // El ajuste de la cartera, borrado.
  year.transfer.push([
    "Nueva",
    url("Banco Uno", "zz"),
    "Plástico",
    "$1.00",
    "January 18, 2026",
    "January 18, 2026 9:00 AM",
  ]);
  await run(dataOf(rows));

  const after = await read();
  const ids = new Set(before.map((m) => m.id));
  const kept = new Set(after.map((m) => m.id));
  expect(
    after
      .filter((m) => !ids.has(m.id))
      .map((m) => [m.name, m.cents])
      .toSorted(byText),
  ).toEqual([
    ["Café", 1_100],
    ["Nueva", 100],
  ]);
  expect(
    before
      .filter((m) => !kept.has(m.id))
      .map((m) => [m.name, m.cents])
      .toSorted(byText),
  ).toEqual([
    ["Café", 1_000],
    ["Cuadrar", 300],
  ]);
  expect(after.find((m) => m.id === inApp.body.id)).toEqual(
    before.find((m) => m.id === inApp.body.id),
  );
  expect(await balances()).toEqual({ Nómina: 136_900, Cartera: 33_400, Plástico: -5_100 });
});

test("un cambio en la configuración actualiza lo importado; las plantillas se respetan", async () => {
  await run();
  const config = baseConfig();
  Object.assign(config.accounts[0] ?? {}, { openingCents: 100_001, archived: true });
  Object.assign(config.categories[1] ?? {}, { essential: false });
  await run(dataOf(baseRows(), config, [{ ...TEMPLATE, name: "Otro nombre" }]));
  expect(await findAccounts(env.DB, ana.userId)).toContainEqual(
    expect.objectContaining({ name: "Nómina", balanceCents: 137_001, archived: true }),
  );
  const [, categories, templates] = await dump();
  expect(categories).toContainEqual(expect.objectContaining({ name: "Casa", essential: 0 }));
  expect(templates).toMatchObject([
    { name: "Renta", last_used_at: Date.parse("2026-01-03T17:00Z") },
  ]);
});

test("se guarda como importado, con la hora de Notion", async () => {
  await run();
  const { movements } = await findMovements(env.DB, ana.userId, { limit: 1, q: "retiro" });
  const createdAt = Date.parse("2026-01-17T17:00Z");
  expect(movements).toMatchObject([{ source: "import", createdAt, updatedAt: createdAt }]);
});

test("se encuentra por nombre, categoría y cuenta", async () => {
  await run();
  expect(await names("quincena")).toEqual(["Quincena", "Quincena"]);
  expect(await names("comer fuera")).toEqual(["Café", "Café"]);
  expect(await names("plastico")).toEqual(["Cuadrar"]);
});

test("un fallo a la mitad no deja nada a medias", async () => {
  await run();
  const before = await dump();
  const data = dataOf();
  const last = data.movements.at(-1);
  if (!last) throw new Error("sin movimientos");
  const broken = { ...last, id: crypto.randomUUID(), importRef: "x", accountId: "no-existe" };
  const accounts = data.accounts.map((a) => ({ ...a, openingCents: 1 }));
  const movements = [...data.movements.slice(3), broken];
  await expect(run({ ...data, accounts, movements })).rejects.toThrow("FOREIGN KEY");
  expect(await dump()).toEqual(before);
});

test.each([
  ["movements", "Renta"],
  ["accounts", "Cartera"],
  ["categories", "Casa"],
])("se detiene si algo importado en %s se editó en la app", async (table, name) => {
  await run();
  await env.DB.prepare(`UPDATE ${table} SET updated_at = updated_at + 1 WHERE name = ?1`)
    .bind(name)
    .run();
  const before = await dump();
  await expect(run()).rejects.toThrow(`«${name}»`);
  expect(await dump()).toEqual(before);
});

test("se detiene si la app ya tiene una cuenta o categoría con un nombre de la configuración", async () => {
  const body = { kind: "cash", openingCents: 0, openingDate: "2026-01-01" };
  await ana.call("POST", "/accounts", { ...body, name: "cartera" });
  await ana.call("POST", "/categories", { name: "Sueldo", kind: "expense" });
  await ana.call("POST", "/categories", { name: "Casa", kind: "expense" });
  const before = await dump();
  const failure = run();
  await expect(failure).rejects.toThrow("«cartera»");
  await expect(failure).rejects.toThrow("«Casa»");
  await expect(failure).rejects.not.toThrow("«Sueldo»");
  expect(await dump()).toEqual(before);
});

test("solo hay a quién importarle si hay exactamente un usuario", async () => {
  expect(await findOnlyUser(env.DB)).toBe(ana.userId);
  await signedInClient("beto");
  await expect(findOnlyUser(env.DB)).rejects.toThrow("2");
  await env.DB.prepare("DELETE FROM user").run();
  await expect(findOnlyUser(env.DB)).rejects.toThrow("0");
});
