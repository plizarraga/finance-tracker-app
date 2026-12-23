import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createClosings } from "./test/closings.ts";
import { createMarchClosing, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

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

test("compara con el saldo de hoy, no con el del último día del mes", async () => {
  await my.create(my.expense({ date: "2026-04-01", cents: 1_000 }));

  const result = await march.resultOfCheck(my.bank, 99_000);

  expect(result).toEqual({
    account: {
      accountId: my.bank,
      answeredCents: 99_000,
      answeredDate: TODAY,
      pendingIds: [],
      reconciledDate: TODAY,
      answerReconciled: true,
      bankCents: 99_000,
      expectedCents: OPENINGS.Débito - 1_000,
      differenceCents: 0,
    },
    hints: [],
  });
});

test("la cuenta que cuadra guarda ese día como el último en que cuadró", async () => {
  await march.resultOfCheck(my.bank, OPENINGS.Débito);

  const accounts = await my.accounts.list();

  expect(new Map(accounts.map((a) => [a.id, a.lastReconciledDate]))).toEqual(
    new Map([
      [my.bank, TODAY],
      [my.cash, null],
      [my.card, null],
    ]),
  );
});

describe("si la respuesta guardada cuadraba al darla", () => {
  const readBank = async () => (await march.get()).accounts.find((a) => a.accountId === my.bank);

  test("sigue siendo cierto cuando un movimiento posterior la descuadra", async () => {
    await march.resultOfCheck(my.bank, OPENINGS.Débito);
    await my.create(my.expense({ accountId: my.bank, cents: 5_700 }));

    const account = await readBank();

    expect(account).toMatchObject({ answerReconciled: true, differenceCents: 5_700 });
  });

  test("deja de serlo al responder otro monto el mismo día, aunque conserva cuándo cuadró", async () => {
    await march.resultOfCheck(my.bank, OPENINGS.Débito);
    await march.resultOfCheck(my.bank, OPENINGS.Débito - 1);

    const account = await readBank();

    expect(account).toMatchObject({
      answerReconciled: false,
      reconciledDate: TODAY,
      differenceCents: -1,
    });
  });

  test("no lo es si solo cuadró por una corrección, hasta repetir la respuesta", async () => {
    await march.resultOfCheck(my.bank, OPENINGS.Débito - 1_000);
    await my.create(my.expense({ accountId: my.bank, cents: 1_000 }));
    const corrected = await readBank();

    const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 1_000);

    expect(corrected).toMatchObject({ answerReconciled: false, differenceCents: 0 });
    expect(account).toMatchObject({ answerReconciled: true, reconciledDate: TODAY });
  });
});

test.each([
  ["no cuadra", 89_000, { bankCents: -31_000, differenceCents: -1_000, reconciledDate: null }],
  ["cuadra", 90_000, { bankCents: -30_000, differenceCents: 0, reconciledDate: TODAY }],
])(
  "en crédito se responde el disponible, con el límite de ese día: %s",
  async (_, available, expected) => {
    await march.cards.setLimit(my.card, TODAY, 120_000);
    await march.cards.setLimit(my.card, "2026-04-10", 500_000);

    const { account } = await march.resultOfCheck(my.card, available);

    expect(account).toMatchObject({ ...expected, expectedCents: OPENINGS.Tarjeta });
  },
);

test("sin límite capturado lo dice y no guarda nada", async () => {
  await march.cards.removeLimit(my.card, "2026-01-01");

  const res = await march.sendCheck(my.card, 1);

  expect(res).toMatchObject(failsWith(422, "credit_limit_missing"));
  expect(await march.list()).toEqual([]);
});

describe("lo que el banco aún no muestra", () => {
  /** Una salida y una entrada de Débito que el banco todavía no muestra. */
  const createPending = async () => {
    const out = await my.create(my.expense({ accountId: my.bank, cents: 700 }));
    const incoming = await my.create(
      my.transfer({ accountId: my.cash, toAccountId: my.bank, cents: 200 }),
    );
    return [out.body.id, incoming.body.id] as const;
  };

  test("no cuenta", async () => {
    const pendingIds = [...(await createPending())];

    const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito, { pendingIds });

    expect(account).toMatchObject({
      pendingIds,
      expectedCents: OPENINGS.Débito,
      differenceCents: 0,
    });
  });

  test("debe ser de la cuenta", async () => {
    const [out] = await createPending();

    const res = await march.sendCheck(my.card, 70_000, { pendingIds: [out] });

    expect(res).toMatchObject(failsWith(422, "pending_not_in_account"));
  });

  test("si después se borra, deja de restar", async () => {
    const [out, incoming] = await createPending();
    await march.resultOfCheck(my.bank, OPENINGS.Débito, { pendingIds: [out, incoming] });
    await my.remove(out);

    const { accounts } = await march.get();

    expect(accounts.find((a) => a.accountId === my.bank)).toMatchObject({
      expectedCents: OPENINGS.Débito,
      differenceCents: 0,
    });
  });
});

test("no deja comprobar un mes que no empieza", async () => {
  const body = { today: TODAY, answeredCents: 1 };

  const res = await createClosings(my.client).check("2026-05", my.bank, body);

  expect(res).toMatchObject(failsWith(422, "month_not_started"));
});

test("no deja comprobar una cuenta archivada", async () => {
  await my.accounts.archive(my.cash);

  const { body } = await march.sendCheck(my.cash, 1);

  expect(body.error).toEqual({
    code: "account_archived",
    message:
      "La cuenta «Efectivo» está archivada y no entra en el cierre. Restáurala para comprobarla.",
  });
});
