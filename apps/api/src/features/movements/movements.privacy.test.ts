import type { Movement } from "contract";
import type { ExpenseBody } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
/** Un id con buena forma que no es de nada. */
const NOTHING = "00000000-0000-4000-8000-000000000000";

let ana: Ledger;
let beto: Ledger;
/** Lo único que ana ha registrado. */
let anaExpense: Movement;
/** Sus saldos después de ese gasto. */
const ANA_BALANCES = { ...OPENINGS, Débito: OPENINGS.Débito - 1_000 };
beforeEach(async () => {
  ana = await createLedger(await signedInClient("ana"), OPENINGS);
  beto = await createLedger(await signedInClient("beto"), OPENINGS);
  const expense = ana.expense({ name: "Privado", accountId: ana.bank, cents: 1_000 });
  anaExpense = (await ana.create(expense)).body;
});

/** Todo lo suyo que beto podría cambiar. */
const anaData = async () => ({
  movements: (await ana.page()).movements,
  balances: await ana.balances(),
});
const untouched = () => ({ movements: [anaExpense], balances: ANA_BALANCES });

test.each<[string, () => Promise<unknown[]>]>([
  ["ve en la lista", async () => (await beto.page()).movements],
  ["ve al filtrar por la cuenta", async () => (await beto.page({ accountId: ana.bank })).movements],
  ["suma", () => beto.totals({ categoryId: ana.food })],
])("no %s lo de otra persona", async (_, read) => {
  const { movements } = await ana.page();

  const seen = await read();

  expect(movements).toEqual([anaExpense]);
  expect(seen).toEqual([]);
});

test("no edita lo de otra persona", async () => {
  const res = await beto.edit(anaExpense.id, beto.expense());

  expect(res).toMatchObject(failsWith(404, "movement_not_found"));
  expect(await anaData()).toEqual(untouched());
});

test("no borra lo de otra persona, y responde como si no existiera", async () => {
  const { status } = await beto.remove(anaExpense.id);

  expect(status).toBe(204);
  expect(await anaData()).toEqual(untouched());
});

test.each<[string, () => Partial<ExpenseBody>, Partial<ExpenseBody>, string]>([
  ["cuenta", () => ({ accountId: ana.bank }), { accountId: NOTHING }, "account_not_found"],
  ["categoría", () => ({ categoryId: ana.food }), { categoryId: NOTHING }, "category_not_found"],
])(
  "usar la %s de otra persona responde igual que si no existiera y no cambia lo suyo",
  async (_, own, none, code) => {
    const theirs = await beto.create(beto.expense(own()));
    const missing = await beto.create(beto.expense(none));

    expect(theirs).toMatchObject(failsWith(404, code));
    expect(theirs).toEqual(missing);
    expect(await anaData()).toEqual(untouched());
  },
);

test("no pasa un movimiento propio a la cuenta de otra persona", async () => {
  const { body } = await beto.create(beto.expense());

  const res = await beto.edit(body.id, beto.expense({ accountId: ana.bank }));

  expect(res).toMatchObject(failsWith(404, "account_not_found"));
  expect(await anaData()).toEqual(untouched());
});

test("no transfiere a la cuenta de otra persona", async () => {
  const res = await beto.create(beto.transfer({ toAccountId: ana.cash }));

  expect(res).toMatchObject(failsWith(404, "account_not_found"));
  expect(await anaData()).toEqual(untouched());
});

test("el mismo id sirve para las dos sin chocar", async () => {
  const { status } = await beto.create(beto.expense({ id: anaExpense.id }));

  expect(status).toBe(201);
  expect(await anaData()).toEqual(untouched());
});
