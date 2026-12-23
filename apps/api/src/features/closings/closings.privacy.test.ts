import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

let ana: Ledger;
let beto: Ledger;
let anaMarch: MarchClosing;
let betoMarch: MarchClosing;
/** Un gasto de ana, que ya entró en las cuentas que cuadró. */
let anaExpenseId: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  ana = await createLedger(await signedInClient("ana"), OPENINGS);
  beto = await createLedger(await signedInClient("beto"), OPENINGS);
  anaMarch = await createMarchClosing(ana, LIMIT);
  betoMarch = await createMarchClosing(beto, LIMIT);
  anaExpenseId = (await ana.create(ana.expense({ cents: 640 }))).body.id;
  await anaMarch.reconcileAll();
});
afterEach(() => {
  vi.useRealTimers();
});

test("no comprueba una cuenta de otra persona", async () => {
  const res = await betoMarch.sendCheck(ana.bank, OPENINGS.Débito);

  expect(res).toMatchObject(failsWith(404, "account_not_found"));
});

test("no marca como pendiente un movimiento de otra persona", async () => {
  const pendingIds = [anaExpenseId];

  const res = await betoMarch.sendCheck(beto.bank, OPENINGS.Débito, { pendingIds });

  expect(res).toMatchObject(failsWith(422, "pending_not_in_account"));
});

test("no ve los cierres ni las respuestas de otra persona", async () => {
  const closings = await betoMarch.list();
  const { accounts } = await betoMarch.get();

  expect(closings).toEqual([]);
  expect(accounts).toMatchObject([
    { accountId: beto.bank, answeredCents: null },
    { accountId: beto.cash, answeredCents: null },
    { accountId: beto.card, answeredCents: null },
  ]);
});

test("no reabre ni cierra con lo que cuadró otra persona", async () => {
  const reopened = await betoMarch.reopen();
  const closed = await betoMarch.close();

  expect(reopened).toMatchObject(failsWith(404, "closing_not_found"));
  expect(closed).toMatchObject(failsWith(422, "accounts_not_reconciled"));
});

test("las pistas no muestran un gasto de otra persona", async () => {
  const { hints } = await betoMarch.resultOfCheck(beto.bank, OPENINGS.Débito - 640);

  expect(hints).toEqual([]);
});

test("el mes que cierra una persona no frena a otra", async () => {
  await anaMarch.closeAll();

  const { status } = await beto.create(beto.expense());

  expect(status).toBe(201);
});
