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
  "credit_limits",
  "l",
  "categories",
  "month_closings",
  "mc",
  "c",
  "closing_accounts",
  "ca",
];

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  const queries = new Map([["SELECT * FROM month_closings mc WHERE mc.closed_at = 1", []]]);
  expect(await findScans(env.DB, queries, TABLES)).toHaveLength(1);
});

test("ninguna consulta del cierre recorre una tabla completa, ni las que revisan si el mes está cerrado", async () => {
  const { db, queries } = recordQueries(env.DB);
  const my = await createLedger(await signedInClient("ana", db));
  const { call } = my.client;
  const purchase = my.expense({ date: "2026-02-10" });
  const { id } = (await my.create(purchase)).body;
  await call("PUT", `/cards/${my.card}/limits/2026-01-01`, { cents: 100_000 });
  const today = new Date().toISOString().slice(0, 10);
  queries.clear();

  const closing = "/closings/2026-02";
  const check = (accountId: string, answeredCents: number) =>
    call("PUT", `${closing}/accounts/${accountId}`, { today, answeredCents });
  const replies = [
    // Primero sin cuadrar, para que busque pistas.
    await check(my.bank, 1),
    await check(my.bank, 99_000),
    await check(my.cash, 20_000),
    await check(my.card, 70_000),
    await call("POST", `${closing}/close`, { today }),
    await call("GET", closing),
    await call("GET", "/closings"),
    await call("GET", "/accounts"),
  ];
  // Las escrituras frenadas por el mes cerrado, y lo que consultan para decir por qué.
  const blocked = [
    await my.create(my.expense({ date: "2026-02-11" })),
    await my.edit(id, { ...purchase, note: "x" }),
    await my.remove(id),
    await call("PATCH", `/accounts/${my.bank}`, { openingCents: 1 }),
    await call("POST", "/closings/2026-01/reopen"),
  ];
  replies.push(await call("POST", `${closing}/reopen`));
  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 200));
  expect(blocked.map(({ status }) => status)).toEqual(blocked.map(() => 422));

  // Sin las de la sesión, que son de Better Auth.
  const own = new Map(
    [...queries].filter(([sql]) =>
      /\b(accounts|movements|month_closings|closing_accounts)\b/.test(sql),
    ),
  );
  for (const write of [
    "UPDATE closing_accounts",
    "UPDATE month_closings",
    "DELETE FROM movements",
  ]) {
    expect([...own.keys()].some((sql) => sql.startsWith(write))).toBe(true);
  }
  expect(await findScans(env.DB, own, TABLES)).toEqual([]);
});
