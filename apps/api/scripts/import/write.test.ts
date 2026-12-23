import { env } from "cloudflare:workers";
import { buildNewExpense } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { findAccounts } from "../../src/features/accounts/accounts.repository.ts";
import { createMovements } from "../../src/features/movements/test/movements.ts";
import { sumMovements } from "../../src/features/movements/movements.repository.ts";
import { signedInClient, type TestClient } from "../../src/test/client.ts";
import { buildCategoryEntry } from "./import-config.factory.ts";
import { dataOf, dump, idOf, importFor, TEMPLATE } from "./imported-db.ts";
import { baseConfig, baseRows } from "./test-source.ts";
import { findOnlyUser } from "./write.ts";

let ana: TestClient;
let my: ReturnType<typeof importFor>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = importFor(ana);
});

const sumOf2025 = () =>
  sumMovements(env.DB, ana.userId, { from: "2025-01-01", to: "2025-12-31", groupBy: "none" });

/** Los movimientos de una base que no están en la otra, por nombre y monto. Se distinguen por su id. */
function onlyIn(some: Awaited<ReturnType<typeof dump>>, other: typeof some) {
  const ids = new Set(other.movements.map((m) => m.id));
  return some.movements.filter((m) => !ids.has(m.id)).map((m) => [m.name, m.cents]);
}

/** Cuántas filas tiene cada tabla. */
const countsOf = (saved: Awaited<ReturnType<typeof dump>>) =>
  Object.fromEntries(Object.entries(saved).map(([table, rows]) => [table, rows.length]));

test("deja los saldos esperados y las sumas de antes de la apertura", async () => {
  await my.run();

  expect(await my.balances()).toEqual({ Nómina: 137_000, Cartera: 34_300, Plástico: -5_200 });
  expect(await sumOf2025()).toMatchObject([
    { type: "expense", count: 2, cents: 30_050 },
    { type: "income", count: 1, cents: 50_000 },
    { type: "transfer", count: 1, cents: 10_000 },
  ]);
});

test("quitar un año de antes de la apertura no mueve ningún saldo", async () => {
  const rows = baseRows();
  delete rows["2025"];
  await my.run();
  const before = await my.balances();

  await my.run(dataOf(rows));

  expect(await my.balances()).toEqual(before);
  expect(await sumOf2025()).toEqual([]);
});

test("importar dos veces deja la base idéntica", async () => {
  const config = baseConfig();
  config.categories.push(buildCategoryEntry({ name: "Vieja", archived: true }));
  await my.run(dataOf(baseRows(), config));
  const before = await dump();

  await my.run(dataOf(baseRows(), config));

  expect(countsOf(before)).toEqual({
    accounts: 3,
    categories: 4,
    templates: 1,
    movements: 10,
    credit_limits: 0,
    card_statements: 0,
    closing_accounts: 0,
    month_closings: 0,
  });
  expect(await dump()).toEqual(before);
});

test("otra exportación corrige un monto y solo eso", async () => {
  const rows = baseRows();
  rows["2026"]?.expense[0]?.splice(3, 1, "$11.00");
  await my.run();
  const before = await dump();

  await my.run(dataOf(rows));

  const after = await dump();

  expect(onlyIn(before, after)).toEqual([["Café", 1_000]]);
  expect(onlyIn(after, before)).toEqual([["Café", 1_100]]);
  expect(await my.balances()).toEqual({ Nómina: 137_000, Cartera: 34_200, Plástico: -5_200 });
});

test("un movimiento que solo cambia de cuenta entra con otro id", async () => {
  const rows = baseRows();
  rows["2026"]?.expense[0]?.splice(2, 1, "Plástico");
  await my.run();
  const before = await dump();

  await my.run(dataOf(rows));

  const after = await dump();

  expect(onlyIn(before, after)).toEqual([["Café", 1_000]]);
  expect(onlyIn(after, before)).toEqual([["Café", 1_000]]);
  expect(await my.balances()).toEqual({ Nómina: 137_000, Cartera: 35_300, Plástico: -6_200 });
});

test("otra exportación borra lo que ya no trae y solo eso", async () => {
  const rows = baseRows();
  rows["2026"]?.income.pop();
  await my.run();
  const before = await dump();

  await my.run(dataOf(rows));

  const after = await dump();

  expect(onlyIn(before, after)).toEqual([["Cuadrar", 300]]);
  expect(onlyIn(after, before)).toEqual([]);
  expect(await my.balances()).toEqual({ Nómina: 137_000, Cartera: 34_000, Plástico: -5_200 });
});

test("otra exportación agrega lo nuevo y solo eso", async () => {
  const day = "January 18, 2026";
  const rows = baseRows();
  rows["2026"]?.transfer.push(["Nueva", "Banco Uno", "Plástico", "$1.00", day, `${day} 9:00 AM`]);
  await my.run();
  const before = await dump();

  await my.run(dataOf(rows));

  const after = await dump();

  expect(onlyIn(before, after)).toEqual([]);
  expect(onlyIn(after, before)).toEqual([["Nueva", 100]]);
  expect(await my.balances()).toEqual({ Nómina: 136_900, Cartera: 34_300, Plástico: -5_100 });
});

test("otra exportación no toca lo registrado en la app", async () => {
  const rows = baseRows();
  rows["2026"]?.expense[0]?.splice(3, 1, "$11.00");
  await my.run();
  const expense = buildNewExpense({
    name: "Desde la app",
    cents: 500,
    accountId: await idOf("accounts", "Cartera"),
    categoryId: await idOf("categories", "Casa"),
  });
  await createMovements(ana).create(expense);
  const inApp = await my.find("desde la app");

  await my.run(dataOf(rows));

  expect(inApp).toMatchObject([{ name: "Desde la app", cents: 500 }]);
  expect(await my.find("desde la app")).toEqual(inApp);
  expect(await my.balances()).toEqual({ Nómina: 137_000, Cartera: 33_700, Plástico: -5_200 });
});

test("un cambio en la configuración actualiza las cuentas y categorías importadas", async () => {
  const config = baseConfig();
  Object.assign(config.accounts[0] ?? {}, { openingCents: 100_001, archived: true });
  Object.assign(config.categories[1] ?? {}, { essential: false });
  await my.run();

  await my.run(dataOf(baseRows(), config));

  const { categories } = await dump();

  expect(await findAccounts(env.DB, ana.userId)).toContainEqual(
    expect.objectContaining({ name: "Nómina", balanceCents: 137_001, archived: true }),
  );
  expect(categories).toContainEqual(expect.objectContaining({ name: "Casa", essential: 0 }));
});

test("un cambio en las plantillas del archivo respeta las que ya están", async () => {
  await my.run();

  await my.run(dataOf(baseRows(), baseConfig(), [{ ...TEMPLATE, name: "Otro nombre" }]));

  const { templates } = await dump();

  expect(templates).toMatchObject([
    { name: "Renta", last_used_at: Date.parse("2026-01-03T17:00Z") },
  ]);
});

test("se guarda como importado, con la hora de Notion", async () => {
  await my.run();

  const [last] = await my.find("retiro");
  const createdAt = Date.parse("2026-01-17T17:00Z");

  expect(last).toMatchObject({ source: "import", createdAt, updatedAt: createdAt });
});

test.each([
  ["nombre", "quincena", ["Quincena", "Quincena"]],
  ["categoría", "comer fuera", ["Café", "Café"]],
  ["cuenta", "plastico", ["Cuadrar"]],
])("se encuentra por %s", async (_, q, expected) => {
  await my.run();

  const found = await my.find(q);

  expect(found.map((m) => m.name)).toEqual(expected);
});

test("hay a quién importarle si hay exactamente un usuario", async () => {
  const userId = await findOnlyUser(env.DB);

  expect(userId).toBe(ana.userId);
});

test("con dos usuarios no se sabe a quién importarle", async () => {
  await signedInClient("beto");

  const user = findOnlyUser(env.DB);

  await expect(user).rejects.toThrow("hay 2");
});

test("sin usuarios no hay a quién importarle", async () => {
  await env.DB.prepare("DELETE FROM user").run();

  const user = findOnlyUser(env.DB);

  await expect(user).rejects.toThrow("hay 0");
});
