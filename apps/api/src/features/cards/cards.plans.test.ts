import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { findScans, recordQueries } from "../../test/record-queries.ts";
import { createLedger } from "../movements/test/ledger.ts";

/** Con los alias que usan sus consultas. */
const TABLES = [
  "accounts",
  "a",
  "movements",
  "m",
  "u",
  "credit_limits",
  "l",
  "card_statements",
  "cs",
  "last",
];

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  const queries = new Map([["SELECT * FROM credit_limits l WHERE l.cents = 1", []]]);
  expect(await findScans(env.DB, queries, TABLES)).toHaveLength(1);
});

test("ninguna consulta de la tarjeta recorre una tabla completa", async () => {
  const { db, queries } = recordQueries(env.DB);
  const my = await createLedger(await signedInClient("ana", db));
  const { call } = my.client;
  await call("PATCH", `/accounts/${my.card}`, { statementDay: 15 });
  const { id } = (await my.create(my.expense({ accountId: my.card, date: "2026-02-10" }))).body;
  const today = new Date().toISOString().slice(0, 10);
  queries.clear();

  const card = `/cards/${my.card}`;
  const statement = `${card}/statements/2026-02-15`;
  const replies = [
    await call("PUT", `${card}/limits/2026-01-01`, { cents: 100_000 }),
    await call("DELETE", `${card}/limits/2026-01-01`),
    await call("PUT", statement, { today, bankCents: 1, dueDate: "2026-02-28" }),
    await call("POST", `${statement}/purchases`, { movementIds: [id], to: "next" }),
    await call("GET", `${card}?today=${today}`),
    await call("GET", "/accounts"),
  ];
  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 200));

  // Sin las de la sesión, que son de Better Auth.
  const own = new Map(
    [...queries].filter(([sql]) => /\b(accounts|credit_limits|card_statements)\b/.test(sql)),
  );
  for (const table of ["movements", "credit_limits", "card_statements"]) {
    expect([...own.keys()].some((sql) => sql.includes(table))).toBe(true);
  }
  expect(await findScans(env.DB, own, TABLES)).toEqual([]);
});
