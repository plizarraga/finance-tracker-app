import { env } from "cloudflare:workers";
import { type MovementFilters, TOTAL_GROUPS } from "contract";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { explain, recordQueries } from "../../test/record-queries.ts";
import { findMovements, sumMovements } from "./movements.repository.ts";
import { createLedger } from "./test/ledger.ts";

const SCANS_MOVEMENTS = /\bSCAN (m|movements)\b/;

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  const plan = await explain(env.DB, "SELECT SUM(m.cents) FROM movements m WHERE m.note = 'x'");
  expect(plan.join()).toMatch(SCANS_MOVEMENTS);
});

test("ninguna consulta recorre la tabla completa de movimientos", async () => {
  const { db, queries } = recordQueries(env.DB);
  const client = await signedInClient("ana", db);
  const my = await createLedger(client);

  // Escrituras, renombres y los rechazos que consultan el porqué.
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

  const own = [...queries].filter(([sql]) => /\bmovements\b/.test(sql));
  // 64 combinaciones × (2 listas + 4 sumatorias), y además las escrituras y los saldos.
  expect(own.length).toBeGreaterThan(64 * 6);
  expect(own.some(([sql]) => sql.startsWith("UPDATE OR IGNORE accounts"))).toBe(true);
  const scans: string[] = [];
  for (const [sql, values] of own) {
    const plan = await explain(env.DB, sql, values);
    if (plan.some((step) => SCANS_MOVEMENTS.test(step))) scans.push(`${sql}\n${plan.join("\n")}`);
  }
  expect(scans).toEqual([]);
});
