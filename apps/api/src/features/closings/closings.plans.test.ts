import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { findScans, queriesOn, recordQueries } from "../../test/record-queries.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, type MarchClosing, TODAY } from "./test/march-closing.ts";

/** Las tablas de las consultas del cierre, que las distinguen de las de la sesión. */
const TABLES = ["accounts", "movements", "month_closings", "closing_accounts"];
/** Las que ninguna debe recorrer completas, con los alias que usan sus consultas. */
const TABLES_AND_ALIASES = [
  ...TABLES,
  "a",
  "m",
  "credit_limits",
  "l",
  "categories",
  "mc",
  "c",
  "ca",
  "pc",
  "assistant_changes",
  "h",
];

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

const { db, queries } = recordQueries(env.DB);
let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana", db), OPENINGS);
  march = await createMarchClosing(my, LIMIT);
});
afterEach(() => {
  vi.useRealTimers();
});

const startsWith = (sql: string) => expect.stringMatching(new RegExp(`^${sql}\\b`));

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  const scan = new Map([["SELECT * FROM month_closings mc WHERE mc.closed_at = 1", []]]);

  const scans = await findScans(env.DB, scan, TABLES_AND_ALIASES);

  expect(scans).toHaveLength(1);
});

/** Con un gasto de `cents` en Débito, comprueba, cierra, consulta y reabre. La primera respuesta no cuadra, para que busque pistas. */
const goThroughClosing = async (cents: number) => [
  await march.sendCheck(my.bank, 1),
  await march.sendCheck(my.bank, OPENINGS.Débito - cents),
  await march.sendCheck(my.cash, OPENINGS.Efectivo),
  await march.sendCheck(my.card, LIMIT + OPENINGS.Tarjeta),
  await march.close(),
  await my.client.call("GET", "/closings/2026-03"),
  await my.client.call("GET", "/closings"),
  await my.client.call("GET", "/accounts"),
  await march.reopen(),
];

test("ninguna consulta del cierre recorre una tabla completa", async () => {
  await my.create(my.expense({ cents: 1_000 }));
  queries.clear();

  const replies = await goThroughClosing(1_000);
  const own = queriesOn(queries, TABLES);

  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 200));
  expect([...own.keys()]).toEqual(
    expect.arrayContaining([
      startsWith("UPDATE closing_accounts"),
      startsWith("UPDATE month_closings"),
    ]),
  );
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});

/** Las escrituras que frena el mes cerrado, y lo que consultan para decir por qué. */
const writeInClosedMonth = async (id: string) => [
  await my.create(my.expense()),
  await my.edit(id, my.expense({ note: "x" })),
  await my.remove(id),
  await my.accounts.edit(my.bank, { openingCents: 1 }),
  await march.reopen("2026-02"),
];

test("las consultas que revisan si el mes está cerrado no recorren una tabla completa", async () => {
  const { body } = await my.create(my.expense());
  await march.closeAll();
  queries.clear();

  const blocked = await writeInClosedMonth(body.id);
  const own = queriesOn(queries, TABLES);

  expect(blocked.map(({ status }) => status)).toEqual(blocked.map(() => 422));
  expect([...own.keys()]).toEqual(expect.arrayContaining([startsWith("DELETE FROM movements")]));
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});
