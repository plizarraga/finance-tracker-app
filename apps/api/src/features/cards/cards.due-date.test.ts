import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchCard, CUT, DUE_DATE, type MarchCard, TODAY } from "./test/march-card.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sale al comparar el corte y se quita al terminar de pagarlo", () => {
  beforeEach(async () => {
    await card.buy("2026-03-18", 5_000);
  });

  test("sin comparar no hay fecha", async () => {
    const dueDates = await card.dueDates();

    expect(dueDates).toEqual([]);
  });

  test("al comparar sale", async () => {
    await card.prepareCaptured(30_000);

    const dueDates = await card.dueDates();

    expect(dueDates).toEqual([DUE_DATE]);
  });

  test("con un centavo por pagar sigue", async () => {
    await card.prepareCaptured(30_000);
    await card.pay("2026-03-20", 29_999);

    const dueDates = await card.dueDates();

    expect(dueDates).toEqual([DUE_DATE]);
  });

  test("con el último centavo se quita", async () => {
    await card.prepareCaptured(30_000);
    await card.pay("2026-03-20", 29_999);
    await card.pay("2026-03-21", 1);

    const dueDates = await card.dueDates();

    expect(dueDates).toEqual([]);
  });
});

test.each([
  [
    "el banco pide más de lo registrado: falta la diferencia",
    { bankCents: 33_000, paidCents: 30_000 },
    { remainingCents: 3_000, dueDates: [DUE_DATE] },
  ],
  [
    "el banco pide menos de lo registrado: ya está pagado",
    { bankCents: 27_000, paidCents: 27_000 },
    { remainingCents: 0, dueDates: [] },
  ],
])(
  "lo que falta es lo mismo que en la tarjeta si %s",
  async (_, { bankCents, paidCents }, expected) => {
    await card.prepareCaptured(bankCents);
    await card.pay("2026-03-20", paidCents);

    const { remainingCents } = await card.statement();
    const dueDates = await card.dueDates();

    expect({ remainingCents, dueDates }).toEqual(expected);
  },
);

test.each([
  ["si falta un centavo, sigue", 9_999, { remainingCents: 1, dueDates: [DUE_DATE] }],
  ["si alcanza, se quita", 10_000, { remainingCents: 0, dueDates: [] }],
])(
  "devoluciones y ajustes a favor posteriores al corte cuentan como pagado: %s",
  async (_, cents, expected) => {
    const later = { accountId: my.card, date: "2026-03-17" };
    await card.prepareCaptured(30_000);
    await my.create(my.income({ ...later, cents: 20_000 }));
    await my.create(my.adjustment({ ...later, cents }));
    await my.create(my.adjustment({ ...later, cents: -500 }));

    const { remainingCents } = await card.statement();
    const dueDates = await card.dueDates();

    expect({ remainingCents, dueDates }).toEqual(expected);
  },
);

test("un pago del mismo día del corte ya venía restado: no cuenta para lo que pide el banco", async () => {
  await card.pay(CUT, 15_000);
  await card.prepareCaptured(30_000 - 15_000);

  const { remainingCents } = await card.statement();
  const dueDates = await card.dueDates();

  expect({ remainingCents, dueDates }).toEqual({ remainingCents: 15_000, dueDates: [DUE_DATE] });
});

test("una devolución y un ajuste del mismo día del corte tampoco cuentan", async () => {
  const sameDay = { accountId: my.card, date: CUT };
  await my.create(my.income({ ...sameDay, cents: 10_000 }));
  await my.create(my.adjustment({ ...sameDay, cents: 5_000 }));
  await card.prepareCaptured(30_000 - 15_000);

  const { remainingCents } = await card.statement();
  const dueDates = await card.dueDates();

  expect({ remainingCents, dueDates }).toEqual({ remainingCents: 15_000, dueDates: [DUE_DATE] });
});

test("con lo que pide el banco pagado no hay fecha, aunque la app tenga una compra de más", async () => {
  const id = await card.buy("2026-03-14", 400);
  await card.prepareCaptured(30_000);
  await card.pay("2026-03-20", 30_000);

  const before = await card.dueDates();
  const { status } = await card.movePurchases([id]);
  const after = await card.dueDates();

  expect(status).toBe(200);
  expect({ before, after }).toEqual({ before: [], after: [] });
});

test("manda el último corte comparado", async () => {
  await card.prepareCaptured(30_000, { dueDate: "2026-03-10" }, "2026-02-15");
  await card.prepareCaptured(30_000, { dueDate: DUE_DATE });

  const dueDates = await card.dueDates();

  expect(dueDates).toEqual([DUE_DATE]);
});
