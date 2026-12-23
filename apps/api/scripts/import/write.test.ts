import { env } from "cloudflare:workers";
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
