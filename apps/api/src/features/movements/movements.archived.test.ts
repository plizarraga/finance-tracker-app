import type { MovementBody } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
});

describe("una cuenta archivada", () => {
  test.each<[string, () => MovementBody]>([
    ["un gasto", () => my.expense({ accountId: my.cash })],
    ["una transferencia que recibe", () => my.transfer({ toAccountId: my.cash })],
  ])("no admite el alta de %s", async (_, bodyOf) => {
    await my.accounts.archive(my.cash);

    const res = await my.create(bodyOf());

    expect(res).toMatchObject(failsWith(422, "account_archived"));
  });

  test("no recibe movimientos editados", async () => {
    const { body } = await my.create(my.expense({ accountId: my.bank }));
    await my.accounts.archive(my.cash);

    const res = await my.edit(body.id, my.expense({ accountId: my.cash }));

    expect(res).toMatchObject(failsWith(422, "account_archived"));
  });

  test("restaurada vuelve a admitir altas", async () => {
    await my.accounts.archive(my.cash);
    await my.accounts.restore(my.cash);

    const { status } = await my.create(my.transfer({ toAccountId: my.cash }));

    expect(status).toBe(201);
  });
});

test("una categoría archivada no admite altas", async () => {
  await my.categories.archive(my.food);

  const res = await my.create(my.expense({ categoryId: my.food }));

  expect(res).toMatchObject(failsWith(422, "category_archived"));
});

describe("lo que ya tenían una cuenta y una categoría archivadas", () => {
  const archiveBoth = async () => {
    await my.accounts.archive(my.cash);
    await my.categories.archive(my.food);
  };

  test("sigue en saldos y búsquedas", async () => {
    const expense = my.expense({ accountId: my.cash, categoryId: my.food, cents: 1_000 });
    const { body } = await my.create(expense);
    await archiveBoth();

    const { movements } = await my.page({ q: "efectivo comida" });

    expect(movements).toEqual([body]);
    expect((await my.balances()).Efectivo).toBe(OPENINGS.Efectivo - 1_000);
  });

  test("se puede corregir", async () => {
    const expense = my.expense({ accountId: my.cash, categoryId: my.food, cents: 1_000 });
    const { body } = await my.create(expense);
    await archiveBoth();

    const { status } = await my.edit(body.id, { ...expense, cents: 1_500 });

    expect(status).toBe(200);
    expect((await my.balances()).Efectivo).toBe(OPENINGS.Efectivo - 1_500);
  });

  test("no se vuelve a crear si se borró", async () => {
    const expense = my.expense({ accountId: my.cash, categoryId: my.food });
    const { body } = await my.create(expense);
    await archiveBoth();
    const removed = await my.remove(body.id);

    const res = await my.create({ ...expense, id: body.id });

    expect(removed.status).toBe(204);
    expect(res).toMatchObject(failsWith(422, "account_archived"));
  });

  test("sí se restaura si se borró", async () => {
    const expense = my.expense({ accountId: my.cash, categoryId: my.food, cents: 1_000 });
    const { body } = await my.create(expense);
    await archiveBoth();
    await my.remove(body.id);

    const res = await my.create({ ...expense, id: body.id, restore: true });

    expect(res).toMatchObject({ status: 201, body: { ...expense, id: body.id } });
    expect((await my.balances()).Efectivo).toBe(OPENINGS.Efectivo - 1_000);
  });
});

test.each<[string, () => MovementBody, number, string]>([
  [
    "la cuenta debe existir",
    () => my.expense({ accountId: "00000000-0000-4000-8000-000000000000" }),
    404,
    "account_not_found",
  ],
  [
    "la categoría debe ser de su tipo",
    () => my.expense({ categoryId: my.salary }),
    422,
    "category_kind_mismatch",
  ],
  [
    "la fecha no puede ser anterior a la apertura",
    () => my.expense({ date: "2025-12-31" }),
    422,
    "date_before_opening",
  ],
])("restaurar no se salta las demás reglas: %s", async (_, bodyOf, status, code) => {
  const res = await my.create({ ...bodyOf(), restore: true });

  expect(res).toMatchObject(failsWith(status, code));
});
