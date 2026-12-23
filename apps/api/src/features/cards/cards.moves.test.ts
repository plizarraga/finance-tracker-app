import type { ExpenseBody } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createMarchClosing } from "../closings/test/march-closing.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchCard, type MarchCard, NEXT_CUT, TODAY } from "./test/march-card.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
/** Antes del corte de marzo: le toca ese. */
const BOUGHT = "2026-03-14";
const NOT_IN_STATEMENT = failsWith(422, "purchases_not_in_statement");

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

describe("pasar al corte siguiente", () => {
  test("la saca de lo que pide el corte, y repetirlo da lo mismo", async () => {
    const id = await card.buy(BOUGHT, 400);
    await card.prepareCaptured(30_000);

    const moved = await card.movePurchases([id]);
    const again = await card.movePurchases([id]);

    expect(moved).toMatchObject({
      status: 200,
      body: {
        askedCents: 30_000,
        afterCents: 400,
        captured: { differenceCents: 0 },
        movedPurchases: [{ id }],
      },
    });
    expect(again).toEqual(moved);
  });

  test("no mueve su fecha: guarda aparte el corte en que entró", async () => {
    const id = await card.buy(BOUGHT, 400);

    await card.movePurchases([id]);

    expect(await card.movement(id)).toMatchObject({ date: BOUGHT, statementDate: NEXT_CUT });
  });

  test("no cambia saldos ni sumas", async () => {
    const id = await card.buy(BOUGHT, 400);
    const totals = await my.totals();

    const { status } = await card.movePurchases([id]);

    expect(status).toBe(200);
    expect(await my.totals()).toEqual(totals);
    expect(await my.balances()).toEqual({ ...OPENINGS, Tarjeta: OPENINGS.Tarjeta - 400 });
  });

  test("solo desde el suyo, no dos cortes después", async () => {
    vi.setSystemTime(new Date("2026-04-20T18:00:00Z"));
    const id = await card.buy(BOUGHT, 400);
    const first = await card.movePurchases([id]);

    const second = await card.movePurchases([id], "next", NEXT_CUT);

    expect(first.status).toBe(200);
    expect(second).toMatchObject(NOT_IN_STATEMENT);
    expect((await card.movement(id)).statementDate).toBe(NEXT_CUT);
  });
});

test("regresarla a su corte la vuelve a pedir en él", async () => {
  const id = await card.buy(BOUGHT, 400);
  await card.movePurchases([id]);

  const { body } = await card.movePurchases([id], "own");

  expect(body).toMatchObject({ askedCents: 30_000 + 400, movedPurchases: [] });
  expect((await card.movement(id)).statementDate).toBeNull();
});

describe("todas o ninguna", () => {
  test.each<[string, () => Promise<string>]>([
    ["es de otro corte", () => card.buy("2026-03-16", 400)],
    ["es de otra cuenta", () => card.buy(BOUGHT, 400, { accountId: my.cash })],
    ["no existe", async () => "00000000-0000-4000-8000-000000000000"],
  ])("no pasa ninguna si una %s", async (_, otherOf) => {
    const id = await card.buy(BOUGHT, 400);
    const other = await otherOf();

    const res = await card.movePurchases([id, other]);

    expect(res).toMatchObject(NOT_IN_STATEMENT);
    expect((await card.statement()).movedPurchases).toEqual([]);
  });

  test("la misma dos veces cuenta como una", async () => {
    const id = await card.buy(BOUGHT, 400);

    const { status, body } = await card.movePurchases([id, id]);

    expect(status).toBe(200);
    expect(body.movedPurchases).toMatchObject([{ id }]);
  });
});

describe("editar una compra pasada de corte", () => {
  const edit = (id: string, change: Partial<ExpenseBody> = {}) =>
    my.edit(id, my.expense({ date: BOUGHT, cents: 500, accountId: my.card, ...change }));

  test.each<[string, () => Partial<ExpenseBody>, string | null]>([
    ["cambiar la fecha la regresa al suyo", () => ({ date: "2026-03-13" }), null],
    ["cambiar la cuenta la regresa al suyo", () => ({ accountId: my.bank }), null],
    ["cambiar otra cosa no", () => ({ note: "x" }), NEXT_CUT],
  ])("%s", async (_, changeOf, statementDate) => {
    const id = await card.buy(BOUGHT, 400);
    await card.movePurchases([id]);

    const res = await edit(id, changeOf());

    expect(res).toMatchObject({ status: 200, body: { statementDate } });
  });

  test("cambiarla a ingreso le quita el corte al que se pasó", async () => {
    const id = await card.buy(BOUGHT, 400);
    await card.movePurchases([id]);

    const res = await my.edit(id, my.income({ date: BOUGHT, cents: 400, accountId: my.card }));

    expect(res).toMatchObject({ status: 200, body: { type: "income", statementDate: null } });
  });

  test("al volver a la tarjeta desde otra cuenta, entra en el que le toca", async () => {
    const id = await card.buy(BOUGHT, 400);
    await card.movePurchases([id]);
    await edit(id, { accountId: my.bank });

    const res = await edit(id, { accountId: my.card });

    expect(res).toMatchObject({ status: 200, body: { statementDate: null } });
  });
});

describe("con el mes cerrado, que no deja mover saldos", () => {
  let id: string;
  beforeEach(async () => {
    id = await card.buy(BOUGHT, 400);
    const march = await createMarchClosing(my, 100_000);
    await march.closeAll();
  });

  test("no se registra otra compra", async () => {
    const res = await my.create(my.expense({ date: BOUGHT }));

    expect(res).toMatchObject(failsWith(422, "month_closed"));
  });

  test("sí se compara con el banco", async () => {
    const before = await my.balances();

    const { status } = await card.capture(30_000);

    expect(status).toBe(200);
    expect(await my.balances()).toEqual(before);
  });

  test("sí se pasan compras de corte y se regresan", async () => {
    const before = await my.balances();

    const moved = await card.movePurchases([id]);
    const returned = await card.movePurchases([id], "own");

    expect([moved.status, returned.status]).toEqual([200, 200]);
    expect(await my.balances()).toEqual(before);
  });
});
