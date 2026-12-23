import { env } from "cloudflare:workers";
import { type MovementFilters, TOTAL_GROUPS } from "contract";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { explain, recordQueries } from "../../test/record-queries.ts";
import { findMovements, sumMovements } from "./movements.repository.ts";
import { createTemplates } from "../templates/test/templates.ts";
import { createLedger } from "./test/ledger.ts";

const CARD_AND_CLOSING_TABLES = [
  "credit_limits",
  "card_statements",
  "month_closings",
  "closing_accounts",
];
/** Las tablas y los alias con que las consultas las nombran. */
const SCANS_TABLE = new RegExp(
  `\\bSCAN (m|u|movements|t|templates|l|mc|ca|c|${CARD_AND_CLOSING_TABLES.join("|")})\\b`,
);

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  for (const table of ["movements m", "templates t", "month_closings mc"]) {
    const plan = await explain(env.DB, `SELECT COUNT(*) FROM ${table} WHERE created_at = 1`);
    expect(plan.join()).toMatch(SCANS_TABLE);
  }
});

test("ninguna consulta de la tarjeta ni del cierre recorre una tabla completa", async () => {
  const { db, queries } = recordQueries(env.DB);
  const client = await signedInClient("ana", db);
  const my = await createLedger(client);
  const today = new Date().toISOString().slice(0, 10);
  const month = "2026-02";
  await client.call("PATCH", `/accounts/${my.card}`, { statementDay: 15 });
  const purchase = my.expense({ accountId: my.card, date: "2026-02-10" });
  const { id } = (await my.create(purchase)).body;
  queries.clear();

  const card = `/cards/${my.card}`;
  const statement = `${card}/statements/2026-02-15`;
  const closing = `/closings/${month}`;
  const check = (accountId: string, answeredCents: number) =>
    client.call("PUT", `${closing}/accounts/${accountId}`, { today, answeredCents });
  const replies = [
    await client.call("PUT", `${card}/limits/2026-01-01`, { cents: 100_000 }),
    await client.call("PUT", `${card}/limits/2026-01-02`, { cents: 100_000 }),
    await client.call("DELETE", `${card}/limits/2026-01-02`),
    await client.call("PUT", statement, { today, bankCents: 1, dueDate: "2026-02-28" }),
    await client.call("POST", `${statement}/purchases`, { movementIds: [id], to: "next" }),
    await client.call("GET", `${card}?today=${today}`),
    // Primero sin cuadrar, para que busque pistas.
    await check(my.bank, 1),
    await check(my.bank, 100_000),
    await check(my.cash, 20_000),
    await check(my.card, 69_000),
    await client.call("POST", `${closing}/close`, { today }),
    await client.call("GET", closing),
    await client.call("GET", "/closings"),
    await client.call("GET", "/accounts"),
  ];
  // Los rechazos consultan el porqué.
  await my.edit(id, { ...purchase, note: "x" });
  await client.call("PATCH", `/accounts/${my.bank}`, { openingCents: 1 });
  replies.push(await client.call("POST", `${closing}/reopen`));
  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 200));

  for (const table of CARD_AND_CLOSING_TABLES) {
    expect([...queries].some(([sql]) => sql.includes(table))).toBe(true);
  }
  const scans: string[] = [];
  for (const [sql, values] of queries) {
    if (!/\b(movements|accounts|month_closings|credit_limits|card_statements)\b/.test(sql))
      continue;
    const plan = await explain(env.DB, sql, values);
    if (plan.some((step) => SCANS_TABLE.test(step) || /\bSCAN (a|accounts)\b/.test(step))) {
      scans.push(`${sql}\n${plan.join("\n")}`);
    }
  }
  expect(scans).toEqual([]);
});

test("ninguna consulta recorre la tabla completa de movimientos ni de plantillas", async () => {
  const { db, queries } = recordQueries(env.DB);
  const client = await signedInClient("ana", db);
  const my = await createLedger(client);

  // Escrituras, renombres y los rechazos que consultan el porqué.
  const templates = createTemplates(my);
  const { body: template } = await templates.create(templates.monthly("2026-03-31"));
  await templates.create(templates.template({ categoryId: my.salary }));
  await templates.edit(template.id, templates.monthly("2026-03-31", { name: "Otra" }));
  const use = templates.use(template.id, "2026-03-31");
  await my.create(use);
  await my.create(templates.use(template.id, "2026-03-31"));
  await my.remove(use.id);
  await templates.skip(template.id, "2026-03-31");
  await templates.list();
  await templates.remove(template.id);
  const { body } = await my.create(my.expense());
  await my.edit(body.id, my.transfer());
  await my.create(my.expense({ date: "2025-01-01" }));
  await my.create(my.expense({ categoryId: my.salary }));
  await client.call("PATCH", `/accounts/${my.bank}`, { name: "Otra" });
  await client.call("PATCH", `/accounts/${my.bank}`, { openingDate: "2026-02-01" });
  await client.call("PATCH", `/categories/${my.food}`, { name: "Otra" });
  await my.balances();
  await my.remove(body.id);

  // Lecturas con todas las combinaciones de filtros.
  const options: MovementFilters[] = [
    { type: "expense" },
    { accountId: my.bank },
    { categoryId: my.food },
    { q: "pan dulce" },
    { from: "2026-01-01" },
    { to: "2026-12-31" },
  ];
  for (let mask = 0; mask < 2 ** options.length; mask++) {
    const filters = Object.assign({}, ...options.filter((_, i) => mask & (1 << i)));
    await findMovements(db, client.userId, { ...filters, limit: 50 });
    await findMovements(db, client.userId, {
      ...filters,
      limit: 50,
      cursor: `2026-05-05,${my.food}`,
    });
    for (const groupBy of TOTAL_GROUPS)
      await sumMovements(db, client.userId, { ...filters, groupBy });
  }

  const own = [...queries].filter(([sql]) => /\b(movements|templates)\b/.test(sql));
  // 64 combinaciones × (2 listas + 4 sumatorias), y además las escrituras y los saldos.
  expect(own.length).toBeGreaterThan(64 * 6);
  expect(own.some(([sql]) => sql.startsWith("UPDATE OR IGNORE accounts"))).toBe(true);
  for (const write of ["INSERT INTO", "UPDATE", "DELETE FROM"]) {
    expect(own.some(([sql]) => sql.startsWith(`${write} templates`))).toBe(true);
  }
  const scans: string[] = [];
  const indexes: string[] = [];
  for (const [sql, values] of own) {
    const plan = await explain(env.DB, sql, values);
    if (sql.includes("m.template_id =")) indexes.push(plan.join("\n"));
    if (plan.some((step) => SCANS_TABLE.test(step))) scans.push(`${sql}\n${plan.join("\n")}`);
  }
  expect(scans).toEqual([]);
  // Saber si una fecha ya se registró no recorre los movimientos de la persona.
  expect(indexes.length).toBeGreaterThanOrEqual(3);
  for (const plan of indexes) expect(plan).toContain("movements_user_template_due_unique");
});
