import { env } from "cloudflare:workers";
import {
  cardStatementSchema,
  type Movement,
  type PurchaseMove,
  type StatementCapture,
  statementDateOf,
} from "contract";
import { type AccountBody, buildStatementCapture, type ExpenseBody } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createAccounts } from "../accounts/test/accounts.ts";
import { createClosings } from "../closings/test/closings.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { statementDateSql } from "./statement-date.ts";
import { createCards } from "./test/cards.ts";

const TODAY = "2026-04-02";
const CUT = "2026-03-15";

let my: Ledger;
let cards: ReturnType<typeof createCards>;
let accounts: ReturnType<typeof createAccounts>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"));
  cards = createCards(my.client);
  accounts = createAccounts(my.client);
  await accounts.edit(my.card, { statementDay: 15 });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Una compra con la tarjeta. */
const buy = async (date: string, cents: number, change: Partial<ExpenseBody> = {}) =>
  (await my.create(my.expense({ date, cents, accountId: my.card, ...change }))).body.id;
const pay = async (date: string, cents: number) =>
  (await my.create(my.transfer({ date, cents, toAccountId: my.card }))).body.id;
const card = (today = TODAY) => cards.get(my.card, today);
async function current() {
  const { currentStatement } = await card();
  if (!currentStatement) throw new Error("sin corte");
  return currentStatement;
}
const setLimit = (fromDate: string, cents: number, id = my.card) =>
  cards.setLimit(id, fromDate, cents);
const capture = (bankCents: number, change: Partial<StatementCapture> = {}, date = CUT) =>
  cards.capture(
    my.card,
    date,
    buildStatementCapture({ today: TODAY, bankCents, dueDate: "2026-03-31", ...change }),
  );
const move = (movementIds: string[], to: PurchaseMove["to"] = "next", date = CUT) =>
  cards.movePurchases(my.card, date, { movementIds, to });
const movementOf = async (id: string) =>
  (await my.page()).movements.find((m) => m.id === id) as Movement;

test("el corte que calcula la base es el de contract", async () => {
  const dates = [
    "2026-12-31",
    "2027-01-01",
    "2027-02-28",
    "2028-02-29",
    "2027-03-15",
    "2027-03-16",
  ];
  const days = [1, 15, 28];
  const { results } = await env.DB.prepare(
    `SELECT d.value AS date, n.value AS day, ${statementDateSql("d.value", "n.value")} AS cut
     FROM json_each(?1) d, json_each(?2) n`,
  )
    .bind(JSON.stringify(dates), JSON.stringify(days))
    .all<{ date: string; day: number; cut: string }>();
  expect(results).toHaveLength(18);
  for (const { date, day, cut } of results) expect(cut).toBe(statementDateOf(date, day));
});

describe("lo que pide el corte", () => {
  test("la compra del día del corte entra y la del siguiente no", async () => {
    await buy(CUT, 1_000);
    await buy("2026-03-16", 200);
    expect(await card()).toMatchObject({
      statementDay: 15,
      owedCents: 31_200,
      currentStatement: {
        date: CUT,
        askedCents: 31_000,
        remainingCents: 31_000,
        afterCents: 200,
        suggestedDueDate: "2026-03-31",
        captured: null,
      },
      nextStatement: { date: "2026-04-15", suggestedDueDate: "2026-04-30" },
    });
  });

  test.each([
    ["antes del corte baja lo que pide", "2026-03-15", 10_000, 20_000, 0, 20_000, 0],
    ["después del corte, parcial", "2026-03-16", 10_000, 30_000, 10_000, 20_000, 0],
    ["después del corte, completo", "2026-03-20", 30_000, 30_000, 30_000, 0, 0],
    ["después del corte, de más", "2026-03-20", 34_000, 30_000, 34_000, 0, 4_000],
  ])("un pago %s", async (_, date, cents, askedCents, paidCents, remainingCents, overpaidCents) => {
    await buy("2026-03-18", 5_000);
    await pay(date, cents);
    const { owedCents, currentStatement } = await card();
    expect(currentStatement).toMatchObject({
      askedCents,
      paidCents,
      remainingCents,
      overpaidCents,
      afterCents: 5_000,
    });
    expect(owedCents).toBe(remainingCents - overpaidCents + 5_000);
  });

  test("devoluciones y ajustes cuentan por su fecha; el disponible sale por la misma puerta", async () => {
    await my.create(my.income({ accountId: my.card, date: "2026-03-14", cents: 700 }));
    await my.create(my.adjustment({ accountId: my.card, date: "2026-03-17", cents: 50 }));
    await my.create(my.adjustment({ accountId: my.card, date: "2026-03-17", cents: -90 }));
    await my.create(my.transfer({ accountId: my.card, toAccountId: my.cash, date: "2026-03-10" }));
    const { owedCents, currentStatement } = await card();
    expect(currentStatement).toMatchObject({ askedCents: 31_300, paidCents: 50, afterCents: 90 });
    expect(owedCents).toBe(31_340);
  });

  test("el día del corte todavía se ve el anterior", async () => {
    expect((await card("2026-04-01")).currentStatement?.date).toBe(CUT);
    vi.setSystemTime(new Date("2026-03-15T18:00:00Z"));
    expect(await card("2026-03-15")).toMatchObject({
      currentStatement: { date: "2026-02-15" },
      nextStatement: { date: CUT },
    });
  });
});

describe("límite", () => {
  test("vale el último que ya aplica, y sube a mitad de mes sin tocar saldos", async () => {
    expect(await card()).toMatchObject({ limitCents: null, limits: [], availableCents: null });
    await setLimit("2026-01-01", 100_000);
    await setLimit("2026-04-02", 150_000);
    const { status, body } = await setLimit("2026-04-20", 200_000);
    expect(status).toBe(200);
    expect(body.limits.map((l) => l.cents)).toEqual([200_000, 150_000, 100_000]);
    expect(await card()).toMatchObject({ limitCents: 150_000, availableCents: 120_000 });
    expect(await card("2026-04-01")).toMatchObject({ limitCents: 100_000, availableCents: 70_000 });
    expect((await my.balances()).Tarjeta).toBe(-30_000);
  });

  test("repetir la fecha lo corrige y se puede quitar", async () => {
    await setLimit("2026-01-01", 100_000);
    expect((await setLimit("2026-01-01", 90_000)).body.limits).toEqual([
      { fromDate: "2026-01-01", cents: 90_000 },
    ]);
    const path = `/cards/${my.card}/limits/2026-01-01`;
    expect((await my.client.call("DELETE", path)).body).toEqual({ limits: [] });
    expect((await my.client.call("DELETE", path)).status).toBe(200);
  });
});

describe("lo que pide el banco", () => {
  test("si coincide no hay nada que explicar", async () => {
    const { status, body } = await capture(30_000);
    expect(status).toBe(200);
    expect(cardStatementSchema.parse(body).captured).toEqual({
      bankCents: 30_000,
      dueDate: "2026-03-31",
      differenceCents: 0,
      candidates: [],
      suggestedIds: [],
    });
    expect(await current()).toEqual(body);
  });

  test("si la app tiene de más, propone las compras cercanas que suman la diferencia", async () => {
    await buy("2026-03-07", 300); // Ocho días antes: ya no es cercana.
    const old = await buy("2026-03-08", 300);
    const near = await buy("2026-03-14", 200);
    const cut = await buy(CUT, 150);
    await buy("2026-03-16", 300);
    const { body } = await capture(30_600);
    expect(body.captured).toMatchObject({ differenceCents: -350, suggestedIds: [cut, near] });
    expect(body.captured?.candidates.map((c) => c.id)).toEqual([cut, near, old]);
    const none = (await capture(30_601)).body.captured;
    expect(none?.candidates).toHaveLength(3);
    expect(none?.suggestedIds).toEqual([]);
  });

  test("si el banco tiene de más, solo dice la diferencia", async () => {
    await buy(CUT, 150);
    expect((await capture(31_000)).body.captured).toMatchObject({
      differenceCents: 850,
      candidates: [],
      suggestedIds: [],
    });
  });

  test.each([
    ["un corte que todavía recibe compras", "2026-04-15", {}, "statement_not_finished"],
    ["una fecha que no es de corte", "2026-03-14", {}, "statement_not_found"],
    ["una fecha límite anterior", CUT, { dueDate: "2026-03-14" }, "due_date_before_statement"],
  ])("no acepta %s", async (_, date, change, code) => {
    const res = await capture(1, change, date);
    expect(res).toMatchObject({ status: 422, body: { error: { code } } });
  });
});

describe("pasar compras de corte", () => {
  test("pasa al siguiente y regresa, sin mover fecha, saldo ni sumas", async () => {
    const id = await buy("2026-03-14", 400);
    await capture(30_000);
    const before = { totals: await my.totals(), balances: await my.balances() };

    for (let time = 0; time < 2; time++) {
      const { status, body } = await move([id]);
      expect(status).toBe(200);
      expect(body).toMatchObject({
        askedCents: 30_000,
        afterCents: 400,
        captured: { differenceCents: 0 },
        movedPurchases: [{ id }],
      });
    }
    expect(await movementOf(id)).toMatchObject({ date: "2026-03-14", statementDate: "2026-04-15" });
    expect({ totals: await my.totals(), balances: await my.balances() }).toEqual(before);

    const { body } = await move([id], "own");
    expect(body).toMatchObject({ askedCents: 30_400, movedPurchases: [] });
    expect((await movementOf(id)).statementDate).toBeNull();
  });

  test("todas o ninguna", async () => {
    const id = await buy("2026-03-14", 400);
    const after = await buy("2026-03-16", 400);
    const cash = (await my.create(my.expense({ date: "2026-03-14" }))).body.id;
    for (const other of [after, cash, crypto.randomUUID()]) {
      expect(await move([id, other])).toMatchObject({
        status: 422,
        body: { error: { code: "purchases_not_in_statement" } },
      });
    }
    expect((await current()).movedPurchases).toEqual([]);
    expect((await move([id, id])).status).toBe(200);
  });

  test("solo se pasa al siguiente del suyo, no dos cortes después", async () => {
    vi.setSystemTime(new Date("2026-04-20T18:00:00Z"));
    const id = await buy("2026-03-14", 400);
    expect((await move([id])).status).toBe(200);
    expect(await move([id], "next", "2026-04-15")).toMatchObject({
      status: 422,
      body: { error: { code: "purchases_not_in_statement" } },
    });
    expect((await movementOf(id)).statementDate).toBe("2026-04-15");
  });

  test("cambiar la fecha o la cuenta la regresa a su corte; cambiar otra cosa no", async () => {
    const id = await buy("2026-03-14", 400);
    const edit = (change: Partial<ExpenseBody>) =>
      my.edit(id, my.expense({ date: "2026-03-14", cents: 500, accountId: my.card, ...change }));
    await move([id]);
    expect((await edit({ note: "x" })).body.statementDate).toBe("2026-04-15");
    expect((await edit({ date: "2026-03-13" })).body.statementDate).toBeNull();
    await edit({});
    await move([id]);
    expect((await edit({ accountId: my.bank })).body.statementDate).toBeNull();
    expect((await edit({})).body.statementDate).toBeNull();
  });
});

describe("la fecha para pagar en la lista de cuentas", () => {
  const dueDates = async () =>
    (await accounts.list()).flatMap(({ paymentDueDate }) => paymentDueDate ?? []);

  test("sale al comparar el corte y se quita al terminar de pagarlo", async () => {
    await buy("2026-03-18", 5_000);
    expect(await dueDates()).toEqual([]);
    await capture(30_000);
    expect(await dueDates()).toEqual(["2026-03-31"]);
    await pay("2026-03-20", 29_999);
    expect(await dueDates()).toEqual(["2026-03-31"]);
    await pay("2026-03-21", 1);
    expect(await dueDates()).toEqual([]);
  });

  test.each([
    ["el banco pide más de lo registrado: falta la diferencia", 33_000, 3_000],
    ["el banco pide menos de lo registrado: ya está pagado", 27_000, 0],
  ])("lo que falta es lo mismo que en la tarjeta si %s", async (_, bankCents, missing) => {
    await capture(bankCents);
    await pay("2026-03-20", Math.min(bankCents, 30_000));
    expect((await current()).remainingCents).toBe(missing);
    expect(await dueDates()).toEqual(missing > 0 ? ["2026-03-31"] : []);
  });

  test("devoluciones y ajustes a favor posteriores al corte también cuentan como pagado", async () => {
    await capture(30_000);
    await my.create(my.income({ accountId: my.card, date: "2026-03-17", cents: 20_000 }));
    await my.create(my.adjustment({ accountId: my.card, date: "2026-03-17", cents: 9_999 }));
    await my.create(my.adjustment({ accountId: my.card, date: "2026-03-17", cents: -500 }));
    expect((await current()).remainingCents).toBe(1);
    expect(await dueDates()).toEqual(["2026-03-31"]);
    await my.create(my.adjustment({ accountId: my.card, date: "2026-03-18", cents: 1 }));
    expect((await current()).remainingCents).toBe(0);
    expect(await dueDates()).toEqual([]);
  });

  test("con lo que pide el banco pagado no hay fecha, aunque la app tenga una compra de más", async () => {
    const id = await buy("2026-03-14", 400);
    await capture(30_000);
    await pay("2026-03-20", 30_000);
    expect(await dueDates()).toEqual([]);
    await move([id]);
    expect(await dueDates()).toEqual([]);
  });

  test("manda el último corte comparado", async () => {
    await capture(30_000, { dueDate: "2026-03-10" }, "2026-02-15");
    await capture(30_000);
    expect(await dueDates()).toEqual(["2026-03-31"]);
  });
});

describe("la apertura de la tarjeta", () => {
  const openOn = (openingDate: string) => accounts.edit(my.card, { openingDate });

  test("un corte anterior no se compara: se dice cuál será el primero", async () => {
    await openOn("2026-03-16");
    expect(await card()).toMatchObject({
      currentStatement: null,
      nextStatement: { date: "2026-04-15" },
    });
    expect(await capture(30_000)).toMatchObject({
      status: 422,
      body: { error: { code: "statement_not_found" } },
    });
  });

  test("el del mismo día sí: ya trae lo que se debía al abrir y las compras de ese día", async () => {
    await openOn(CUT);
    await buy(CUT, 1_000);
    expect((await current()).askedCents).toBe(31_000);
    expect((await capture(31_000)).status).toBe(200);
  });

  test("si todavía no llega, el primer corte es el siguiente a ella", async () => {
    await openOn("2026-04-20");
    expect(await card()).toMatchObject({
      currentStatement: null,
      nextStatement: { date: "2026-05-15" },
    });
  });

  test("al moverla después de un corte ya comparado, Cuentas tampoco pide pagarlo", async () => {
    await capture(30_000);
    await openOn("2026-03-16");
    const reopened = (await accounts.list()).find(({ id }) => id === my.card);
    expect(reopened?.paymentDueDate).toBeNull();
  });
});

/** Cierra marzo con las tres cuentas cuadradas; la de crédito se contesta con su disponible. */
async function closeMarch() {
  const closings = createClosings(my.client);
  const limit = 100_000;
  await setLimit("2026-01-01", limit);
  const { Débito = 0, Efectivo = 0, Tarjeta = 0 } = await my.balances();
  await closings.check("2026-03", my.bank, { today: TODAY, answeredCents: Débito });
  await closings.check("2026-03", my.cash, { today: TODAY, answeredCents: Efectivo });
  await closings.check("2026-03", my.card, { today: TODAY, answeredCents: limit + Tarjeta });
  const { status } = await closings.close("2026-03", TODAY);
  if (status !== 200) throw new Error(`No se cerró el mes de prueba: ${status}`);
}

test("con el mes cerrado se compara y se pasan compras: ninguna mueve un saldo", async () => {
  const id = await buy("2026-03-14", 400);
  await closeMarch();
  expect((await my.create(my.expense({ date: "2026-03-14" }))).body).toMatchObject({
    error: { code: "month_closed" },
  });
  const before = await my.balances();
  expect((await capture(30_000)).status).toBe(200);
  expect((await move([id])).status).toBe(200);
  expect((await move([id], "own")).status).toBe(200);
  expect(await my.balances()).toEqual(before);
});

describe("restaurar una compra pasada de corte", () => {
  const purchase = (change: Partial<ExpenseBody> = {}) =>
    my.expense({ date: "2026-03-14", cents: 400, accountId: my.card, ...change });

  test("vuelve en el corte en que estaba", async () => {
    const id = await buy("2026-03-14", 400);
    await move([id]);
    const before = await movementOf(id);
    await my.remove(id);
    const back = await my.create(purchase({ id, restore: true, statementDate: "2026-04-15" }));
    expect(back).toMatchObject({ status: 201, body: { statementDate: before.statementDate } });
    expect((await current()).movedPurchases.map((one) => one.id)).toEqual([id]);
  });

  test.each([
    ["un alta normal", { statementDate: "2026-04-15" }],
    ["un corte anterior a la compra", { restore: true, statementDate: "2026-02-15" }],
  ])("no lo acepta %s", async (_, change) => {
    expect((await my.create(purchase(change))).status).toBe(400);
  });

  test.each([
    ["el que le toca por su fecha", { date: "2026-03-16" }],
    ["uno que no es el siguiente al suyo", { date: "2026-02-14" }],
  ])("no guarda como excepción %s", async (_, change) => {
    const back = await my.create(
      purchase({ ...change, restore: true, statementDate: "2026-04-15" }),
    );
    expect(back).toMatchObject({ status: 201, body: { statementDate: null } });
  });

  test("si mientras tanto cambió el día de corte, vuelve sin la excepción", async () => {
    const id = await buy("2026-03-14", 400);
    await move([id]);
    await my.remove(id);
    await accounts.edit(my.card, { statementDay: 20 });
    const back = await my.create(purchase({ id, restore: true, statementDate: "2026-04-15" }));
    expect(back).toMatchObject({ status: 201, body: { statementDate: null } });
  });

  test("solo se guarda en una tarjeta con ese día de corte", async () => {
    const restore = { restore: true, statementDate: "2026-04-15" };
    const other = await my.create(purchase({ ...restore, accountId: my.bank }));
    expect(other).toMatchObject({ status: 201, body: { statementDate: null } });
    const oldDay = await my.create(purchase({ ...restore, statementDate: "2026-04-10" }));
    expect(oldDay).toMatchObject({ status: 201, body: { statementDate: null } });
  });
});

describe("solo tarjetas propias", () => {
  test("el día de corte es de crédito y del 1 al 28", async () => {
    const { create, edit } = createAccounts(my.client);
    const code = "statement_day_not_credit";
    expect(await edit(my.bank, { statementDay: 5 })).toMatchObject({ body: { error: { code } } });
    const cash: AccountBody = {
      name: "X",
      kind: "cash",
      openingCents: 0,
      openingDate: CUT,
      statementDay: 5,
    };
    expect(await create(cash)).toMatchObject({ body: { error: { code } } });
    expect((await edit(my.card, { statementDay: 29 })).status).toBe(400);
    expect((await edit(my.card, { name: "Otra" })).body).toMatchObject({ statementDay: 15 });
    expect((await edit(my.card, { kind: "checking" })).body).toMatchObject({ statementDay: null });
  });

  test("sin día de corte no hay cortes", async () => {
    await my.client.call("PATCH", `/accounts/${my.card}`, { statementDay: null });
    expect(await card()).toMatchObject({
      owedCents: 30_000,
      currentStatement: null,
      nextStatement: null,
    });
    expect((await capture(1)).status).toBe(422);
  });

  test("una cuenta que no es de crédito responde 422 y una ajena, 404", async () => {
    const id = await buy("2026-03-14", 400);
    const beto = await createLedger(await signedInClient("beto"));
    const calls = (account: string): [string, string, unknown?][] => [
      ["GET", `/cards/${account}?today=${TODAY}`],
      ["PUT", `/cards/${account}/limits/${CUT}`, { cents: 1 }],
      ["DELETE", `/cards/${account}/limits/${CUT}`],
      [
        "PUT",
        `/cards/${account}/statements/${CUT}`,
        { today: TODAY, bankCents: 1, dueDate: "2026-03-31" },
      ],
      ["POST", `/cards/${account}/statements/${CUT}/purchases`, { movementIds: [id], to: "next" }],
    ];
    for (const [method, path, body] of calls(my.card)) {
      expect((await beto.client.call(method, path, body)).status).toBe(404);
    }
    for (const [method, path, body] of calls(my.bank)) {
      expect((await my.client.call(method, path, body)).status).toBe(422);
    }
    // Con su propia tarjeta tampoco alcanza la compra de otra persona.
    await beto.client.call("PATCH", `/accounts/${beto.card}`, { statementDay: 15 });
    const own = `/cards/${beto.card}/statements/${CUT}/purchases`;
    expect((await beto.client.call("POST", own, { movementIds: [id], to: "next" })).status).toBe(
      422,
    );
    expect(await current()).toMatchObject({ movedPurchases: [], captured: null });
    expect((await card()).limits).toEqual([]);
  });

  test("`today` no puede alejarse del día real", async () => {
    const path = `/cards/${my.card}?today=2026-04-10`;
    expect((await my.client.call("GET", path)).status).toBe(400);
  });
});
