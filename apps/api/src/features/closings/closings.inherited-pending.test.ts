import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { type CheckBody, createClosings } from "./test/closings.ts";
import { createMarchClosing, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;
const FEBRUARY = "2026-02";
const CHEQUE = 3_000;

let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  march = await createMarchClosing(my, LIMIT);
});
afterEach(() => {
  vi.useRealTimers();
});

const checkBank = (month: string, answeredCents: number, change: Partial<CheckBody> = {}) =>
  createClosings(my.client).check(month, my.bank, { today: TODAY, answeredCents, ...change });
const readBank = async () => (await march.get()).accounts.find((a) => a.accountId === my.bank);

/** Un cheque de febrero que el banco todavía no cobra, apartado al cuadrar febrero. */
async function setAsideCheque(): Promise<string> {
  const { body } = await my.create(
    my.expense({ accountId: my.bank, date: "2026-02-26", cents: CHEQUE }),
  );
  await checkBank(FEBRUARY, OPENINGS.Débito, { pendingIds: [body.id] });
  return body.id;
}

/** Cuadra lo que falta de febrero, sin contar el banco, y lo cierra. */
async function closeFebruary() {
  const closings = createClosings(my.client);
  await closings.check(FEBRUARY, my.cash, { today: TODAY, answeredCents: OPENINGS.Efectivo });
  await closings.check(FEBRUARY, my.card, {
    today: TODAY,
    answeredCents: LIMIT + OPENINGS.Tarjeta,
  });
  return march.close(FEBRUARY);
}

test("sin respuesta en el mes, hereda lo que se apartó al cerrar el anterior", async () => {
  const cheque = await setAsideCheque();
  const { status } = await closeFebruary();

  const account = await readBank();

  expect(status).toBe(200);
  expect(account).toMatchObject({
    answeredCents: null,
    pendingIds: [cheque],
    expectedCents: OPENINGS.Débito,
    differenceCents: null,
  });
});

test("lo heredado sirve para cuadrar el mes sin que el banco lo haya cobrado", async () => {
  await setAsideCheque();
  const { pendingIds = [] } = (await readBank()) ?? {};

  const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito, { pendingIds });

  expect(account).toMatchObject({ pendingIds, differenceCents: 0 });
});

test("con respuesta en el mes manda lo guardado, aunque sea una lista vacía", async () => {
  await setAsideCheque();
  await march.resultOfCheck(my.bank, OPENINGS.Débito - CHEQUE, { pendingIds: [] });

  const account = await readBank();

  expect(account).toMatchObject({ pendingIds: [], differenceCents: 0 });
});

test("hereda del más reciente con respuesta, no de uno más viejo", async () => {
  const cheque = await setAsideCheque();
  await checkBank("2026-01", OPENINGS.Débito, { pendingIds: [cheque] });
  await checkBank(FEBRUARY, OPENINGS.Débito - CHEQUE, { pendingIds: [] });

  const account = await readBank();

  expect(account).toMatchObject({ pendingIds: [], expectedCents: OPENINGS.Débito - CHEQUE });
});

test("no hereda el que se borró, y conserva los demás", async () => {
  const cheque = await setAsideCheque();
  const { body: other } = await my.create(my.expense({ date: "2026-02-27", cents: 500 }));
  await checkBank(FEBRUARY, OPENINGS.Débito, { pendingIds: [cheque, other.id] });
  await my.remove(cheque);

  const account = await readBank();

  expect(account).toMatchObject({ pendingIds: [other.id], expectedCents: OPENINGS.Débito });
});

test("leer lo heredado no empieza el mes ni deja cerrarlo", async () => {
  await setAsideCheque();
  await readBank();

  const res = await march.close();

  expect(res).toMatchObject(failsWith(422, "accounts_not_reconciled"));
  expect((await march.list()).map(({ month }) => month)).toEqual([FEBRUARY]);
});
