import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { findScans, queriesOn, recordQueries } from "../../test/record-queries.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createMarchCard, type MarchCard, TODAY } from "./test/march-card.ts";

/** Las tablas de las consultas de la tarjeta, que las distinguen de las de la sesión. */
const TABLES = ["accounts", "credit_limits", "card_statements"];
/** Las que ninguna debe recorrer completas, con los alias que usan sus consultas. */
const TABLES_AND_ALIASES = [...TABLES, "movements", "a", "m", "u", "l", "cs", "last"];

const { db, queries } = recordQueries(env.DB);
let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana", db));
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

test("la comprobación reconoce una consulta que recorre toda la tabla", async () => {
  const scan = new Map([["SELECT * FROM credit_limits l WHERE l.cents = 1", []]]);

  const scans = await findScans(env.DB, scan, TABLES_AND_ALIASES);

  expect(scans).toHaveLength(1);
});

/** Todo lo que se puede hacer con la tarjeta, y la lista de cuentas, que dice cuándo pagarla. */
const useCard = async (purchaseId: string) => [
  await card.setLimit("2026-01-01", 100_000),
  await card.removeLimit("2026-01-01"),
  await card.capture(1),
  await card.movePurchases([purchaseId]),
  await my.client.call("GET", `/cards/${my.card}?today=${TODAY}`),
  await my.client.call("GET", `/accounts?today=${TODAY}`),
];

test("la lista de cuentas lee todas las tarjetas con las mismas consultas que una", async () => {
  const countQueries = async () => {
    queries.clear();
    await my.accounts.list(TODAY);
    return queriesOn(queries, TABLES).size;
  };
  const withOne = await countQueries();
  await my.account("Otra", { kind: "credit", statementDay: 20 });

  const withTwo = await countQueries();

  expect({ withOne, withTwo }).toEqual({ withOne: 2, withTwo: 2 });
});

test("ninguna consulta de la tarjeta recorre una tabla completa", async () => {
  const purchaseId = await card.buy("2026-03-10", 1_000);
  queries.clear();

  const replies = await useCard(purchaseId);
  const own = queriesOn(queries, TABLES);

  expect(replies.map(({ status }) => status)).toEqual(replies.map(() => 200));
  expect([...own.keys()]).toEqual(
    expect.arrayContaining([
      expect.stringContaining("movements"),
      expect.stringContaining("credit_limits"),
      expect.stringContaining("card_statements"),
    ]),
  );
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});
