import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import {
  createMarchClosing,
  LAST_DAY,
  type MarchClosing,
  MONTH,
  TODAY,
} from "./test/march-closing.ts";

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

const { Débito, Efectivo } = OPENINGS;
/** Con lo que cuadra la tarjeta: el límite menos lo que se debe. */
const AVAILABLE = LIMIT + OPENINGS.Tarjeta;

test("a medias, conserva lo que ya se comprobó", async () => {
  await march.resultOfCheck(my.bank, Débito);

  const { accounts } = await march.get();

  expect(accounts).toMatchObject([
    { accountId: my.bank, differenceCents: 0 },
    { accountId: my.cash, answeredCents: null, bankCents: null, differenceCents: null },
    { accountId: my.card, answeredCents: null },
  ]);
});

test("a medias no cierra, y dice cuáles faltan", async () => {
  await march.resultOfCheck(my.bank, Débito);

  const res = await march.close();

  expect(res).toMatchObject(failsWith(422, "accounts_not_reconciled"));
  expect(res.body.error?.message).toContain("Efectivo, Tarjeta");
  expect(res.body.error?.message).not.toContain("Débito");
});

describe("una cuenta que cuadró y luego se movió", () => {
  test("ya no cuadra y no deja cerrar", async () => {
    await march.reconcileAll();
    await my.create(my.expense({ accountId: my.bank, cents: 1_000 }));

    const { body } = await march.close();

    expect(body.error?.message).toContain("Débito");
    expect((await march.get()).accounts[0]).toMatchObject({
      accountId: my.bank,
      differenceCents: 1_000,
      reconciledDate: TODAY,
    });
  });

  test("al regresar a su saldo, deja cerrar", async () => {
    await march.reconcileAll();
    const { body } = await my.create(my.expense());
    await my.remove(body.id);

    const { status } = await march.close();

    expect(status).toBe(200);
  });
});

describe("una cuenta que respondió algo que no cuadraba y ahora coincide", () => {
  /** Débito respondió 1,000 menos ese día; después se registra un gasto por esa misma cantidad. */
  const answerThenMatch = async (answeredOn: string) => {
    await march.reconcileAll();
    await march.resultOfCheck(my.bank, Débito - 1_000, { today: answeredOn });
    await my.create(my.expense({ accountId: my.bank, cents: 1_000 }));
  };

  test("no deja cerrar si respondió otro día: el banco también pudo cambiar", async () => {
    await answerThenMatch("2026-04-01");

    const res = await march.close();

    expect(res).toMatchObject(failsWith(422, "accounts_not_reconciled"));
    expect(res.body.error?.message).toContain("Débito");
    expect((await march.get()).accounts[0]).toMatchObject({ differenceCents: 0 });
  });

  test("deja cerrar si respondió hoy: el gasto era el que faltaba", async () => {
    await answerThenMatch(TODAY);

    const { status } = await march.close();

    expect(status).toBe(200);
  });
});

test("lo que cuadró otro día y sigue igual deja cerrar", async () => {
  await march.reconcileAll(MONTH, "2026-04-01");

  const { status } = await march.close();

  expect(status).toBe(200);
});

test("las archivadas no hacen falta", async () => {
  await my.accounts.archive(my.cash);
  await march.resultOfCheck(my.bank, Débito);
  await march.resultOfCheck(my.card, AVAILABLE);

  const { status } = await march.close();

  expect(status).toBe(200);
  expect((await march.get()).accounts).toMatchObject([
    { accountId: my.bank },
    { accountId: my.card },
  ]);
});

test("no cierra un mes sin terminar", async () => {
  const res = await march.close("2026-04");

  expect(res).toMatchObject(failsWith(422, "month_not_finished"));
});

test("en su último día todavía no se cierra, aunque todo cuadre", async () => {
  vi.setSystemTime(new Date(`${LAST_DAY}T18:00:00Z`));
  await march.reconcileAll(MONTH, LAST_DAY);

  const res = await march.close(MONTH, LAST_DAY);

  expect(res).toMatchObject(failsWith(422, "month_not_finished"));
  expect((await march.get()).closedAt).toBeNull();
});

test("no cierra uno anterior al último cerrado", async () => {
  await march.closeAll();

  const res = await march.close("2026-02");

  expect(res).toMatchObject(failsWith(422, "later_month_closed"));
});

describe("cerrado", () => {
  test("guarda cuándo se cerró, y cerrarlo de nuevo devuelve lo mismo", async () => {
    const closed = await march.closeAll();

    const again = await march.close();

    expect(closed.closedAt).toBe(Date.now());
    expect(again).toEqual({ status: 200, body: closed });
  });

  test("muestra lo que cuadró aunque el saldo siga cambiando", async () => {
    const closed = await march.closeAll();
    const { status } = await my.create(my.expense({ date: "2026-04-01" }));

    const current = await march.get();

    expect(status).toBe(201);
    expect(current).toEqual(closed);
  });

  test("ya no deja comprobar", async () => {
    await march.closeAll();

    const res = await march.sendCheck(my.bank, 1);

    expect(res).toMatchObject(failsWith(422, "month_closed"));
  });

  test("no muestra una archivada que no cuadraba, aunque después se restaure", async () => {
    await march.resultOfCheck(my.cash, Efectivo - 1);
    await my.accounts.archive(my.cash);
    await march.resultOfCheck(my.bank, Débito);
    await march.resultOfCheck(my.card, AVAILABLE);
    const { body: closed } = await march.close();
    const restored = await my.accounts.restore(my.cash);

    const current = await march.get();

    expect(closed.accounts.map((a) => a.accountId)).toEqual([my.bank, my.card]);
    expect(restored.body.archived).toBe(false);
    expect(current).toEqual(closed);
  });

  test("sigue mostrando la que cuadró y después se archivó", async () => {
    const closed = await march.closeAll();
    const archived = await my.accounts.archive(my.bank);

    const current = await march.get();

    expect(archived.body.archived).toBe(true);
    expect(current).toEqual(closed);
  });

  test.each([
    ["corregir", () => march.cards.setLimit(my.card, "2026-01-01", 120_000)],
    ["quitar", () => march.cards.removeLimit(my.card, "2026-01-01")],
  ])("%s el límite no lo cambia", async (_, changeLimit) => {
    const closed = await march.closeAll();
    const { status } = await changeLimit();

    const current = await march.get();

    expect(status).toBe(200);
    expect(current).toEqual(closed);
  });
});
