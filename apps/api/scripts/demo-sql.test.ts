import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { findAccounts } from "../src/features/accounts/accounts.repository.ts";
import { getCard } from "../src/features/cards/cards.service.ts";
import { findMovements, sumMovements } from "../src/features/movements/movements.repository.ts";
import { findTemplates } from "../src/features/templates/templates.repository.ts";
import { runSql } from "../src/test/run-sql.ts";
import { blockersSql, buildDemoSql } from "./demo-sql.ts";
import { buildCreateUserSql } from "./user-sql.ts";

const TODAY = "2026-12-22";

const count = (where = "1") =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM movements WHERE ${where}`).first<number>("n");
const blockers = () => env.DB.prepare(blockersSql()).first();

async function withUser(): Promise<string> {
  await runSql(
    await buildCreateUserSql({
      email: "prueba@example.com",
      name: "Prueba",
      password: "una-clave-de-prueba",
    }),
  );
  return (await env.DB.prepare("SELECT id FROM user").first<string>("id")) ?? "";
}

test("llena la cuenta con unos 600 movimientos de los cuatro tipos, entre 2024 y hoy", async () => {
  await withUser();
  await runSql(buildDemoSql(TODAY));
  const { results } = await env.DB.prepare(
    "SELECT type, MIN(date) AS first, MAX(date) AS last FROM movements GROUP BY type ORDER BY type",
  ).all<{ type: string; first: string; last: string }>();
  expect(results.map(({ type }) => type)).toEqual(["adjustment", "expense", "income", "transfer"]);
  expect(results.every(({ first, last }) => first >= "2024-01-01" && last <= TODAY)).toBe(true);
  const total = await count();
  expect(total).toBeGreaterThan(550);
  expect(total).toBeLessThan(700);
  expect(await count("name = ''")).toBeGreaterThan(0);
  expect(await count("length(name) > 60")).toBeGreaterThan(0);
});

test("hay una cuenta archivada en ceros y una de crédito con deuda", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const accounts = await findAccounts(env.DB, userId);
  expect(accounts.filter((a) => a.archived).map((a) => a.balanceCents)).toEqual([0]);
  const debts = accounts.filter((a) => a.kind === "credit").map((a) => a.balanceCents);
  expect(debts).toHaveLength(1);
  expect(debts[0]).toBeLessThan(0);
  // Las demás nunca deberían quedar en rojo: serían datos que no se parecen a los de verdad.
  expect(accounts.filter((a) => a.kind !== "credit" && a.balanceCents < 0)).toEqual([]);
});

// El día 20 se paga lo del mes anterior: en cualquier día queda algo de este corte por pagar.
test.each(["2026-12-12", "2026-12-13", "2026-12-22", "2027-01-05"])(
  "el %s la tarjeta tiene límite y un corte por pagar, con compras a los dos lados",
  async (today) => {
    const userId = await withUser();
    await runSql(buildDemoSql(today));
    const accounts = await findAccounts(env.DB, userId);
    const id = accounts.find((a) => a.kind === "credit")?.id ?? "";
    const card = await getCard(env.DB, userId, id, today);
    const cut = card.currentStatement?.date ?? "";
    expect(card.limitCents).toBe(50_000_00);
    expect(card.currentStatement?.remainingCents).toBeGreaterThan(0);
    expect(card.currentStatement?.afterCents).toBeGreaterThan(0);
    expect(await count(`date = '${cut}' AND name = 'Taxi de regreso'`)).toBe(1);
  },
);

test("se encuentran por nombre, categoría y cuenta, como los de la API", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  for (const q of ["taxi", "restaurantes", "tarjeta azul"]) {
    const page = await findMovements(env.DB, userId, { q, limit: 5 });
    expect(page.movements.length, q).toBe(5);
  }
  expect(await sumMovements(env.DB, userId, { q: "axi", groupBy: "none" })).toEqual([]);
});

test("correrlo otra vez no duplica, y otro día solo agrega lo nuevo", async () => {
  await withUser();
  await runSql(buildDemoSql("2026-12-10"));
  const before = await count();
  await runSql(buildDemoSql("2026-12-10"));
  expect(await count()).toBe(before);
  await runSql(buildDemoSql(TODAY));
  expect(await count("date <= '2026-12-10'")).toBe(before);
  expect(await count()).toBeGreaterThan(before ?? 0);
});

test("crea unas 15 plantillas de todas las formas, y repetirlo no las duplica ni las cambia", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const templates = await findTemplates(env.DB, userId);
  expect(templates.length).toBeGreaterThanOrEqual(15);
  expect(new Set(templates.map(({ type }) => type))).toEqual(
    new Set(["expense", "income", "transfer"]),
  );
  expect(templates.filter(({ nextDate }) => nextDate === TODAY)).toHaveLength(1);
  expect(templates.filter(({ nextDate }) => nextDate && nextDate < TODAY)).toHaveLength(1);
  expect(new Set(templates.map(({ repeatMonths }) => repeatMonths))).toEqual(
    new Set([null, 1, 6, 12]),
  );
  expect(templates.some(({ cents }) => cents === null)).toBe(true);
  const archived = (await findAccounts(env.DB, userId)).find((account) => account.archived);
  expect(templates.filter(({ accountId }) => accountId === archived?.id)).toHaveLength(1);

  await runSql(buildDemoSql("2026-12-23"));
  expect(await findTemplates(env.DB, userId)).toEqual(templates);
});

test("con un movimiento ajeno lo detecta y no escribe nada", async () => {
  await withUser();
  await runSql(buildDemoSql("2024-02-01"));
  expect(await blockers()).toEqual({ users: 1, movements: 0, names: 0 });
  await env.DB.prepare(
    "UPDATE movements SET source = 'app' WHERE id = (SELECT MIN(id) FROM movements)",
  ).run();
  expect(await blockers()).toMatchObject({ movements: 1 });
  const before = await count();
  await runSql(buildDemoSql(TODAY));
  expect(await count()).toBe(before);
});

test("detecta una cuenta ajena con el mismo nombre que una de prueba", async () => {
  await withUser();
  await env.DB.prepare(
    `INSERT INTO accounts (id, user_id, name, name_search, kind, opening_cents, opening_date,
         earns_yield, sort_order, created_at, updated_at)
       SELECT 'x', id, 'Efectivo', 'efectivo', 'cash', 0, '2024-01-01', 0, 0, 0, 0 FROM user`,
  ).run();
  expect(await blockers()).toEqual({ users: 1, movements: 0, names: 1 });
});
