import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, OPENING, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
});

describe("cambiar un gasto por una transferencia en otra fecha", () => {
  const editExpense = async () => {
    const { body: before } = await my.create(
      my.expense({ name: "Pago", cents: 1_000, categoryId: my.food }),
    );
    const transfer = my.transfer({
      name: "Pago",
      date: "2026-04-01",
      cents: 2_000,
      accountId: my.bank,
      toAccountId: my.cash,
    });
    return { before, transfer, edited: await my.edit(before.id, transfer) };
  };

  test("devuelve lo nuevo y conserva su id y su creación", async () => {
    const { before, transfer, edited } = await editExpense();

    expect(edited).toMatchObject({
      status: 200,
      body: { ...transfer, id: before.id, categoryId: null, createdAt: before.createdAt },
    });
  });

  test("mueve los saldos de lo nuevo y deja de mover los de lo viejo", async () => {
    const { transfer } = await editExpense();

    const balances = await my.balances();

    expect(balances).toEqual({
      ...OPENINGS,
      Débito: OPENINGS.Débito - transfer.cents,
      Efectivo: OPENINGS.Efectivo + transfer.cents,
    });
  });

  test("se busca por lo nuevo y ya no por lo viejo", async () => {
    const { transfer } = await editExpense();

    const byOldCategory = await my.names({ q: "comida" });
    const byNewType = await my.names({ q: "transferencia efectivo" });

    expect(byOldCategory).toEqual([]);
    expect(byNewType).toEqual([transfer.name]);
  });
});

test("editar uno que no existe responde 404", async () => {
  const res = await my.edit("00000000-0000-4000-8000-000000000000", my.expense());

  expect(res).toMatchObject(failsWith(404, "movement_not_found"));
});

test("borrar dos veces no es error y regresa el saldo", async () => {
  const { body } = await my.create(my.expense());

  const first = await my.remove(body.id);
  const second = await my.remove(body.id);

  expect([first.status, second.status]).toEqual([204, 204]);
  expect(await my.balances()).toEqual(OPENINGS);
});

test("crear con el mismo id deshace el borrado", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const expense = my.expense({ id, cents: 1_000 });
  await my.create(expense);
  await my.remove(id);

  const { status } = await my.create(expense);

  expect(status).toBe(201);
  expect((await my.balances()).Débito).toBe(OPENINGS.Débito - 1_000);
});

describe("un movimiento del mismo día de la apertura", () => {
  let id: string;
  beforeEach(async () => {
    const { body } = await my.create(my.expense({ date: OPENING, cents: 1_000 }));
    id = body.id;
  });

  test("se edita", async () => {
    const { status } = await my.edit(id, my.expense({ date: OPENING, cents: 2_500 }));

    expect(status).toBe(200);
    expect(await my.balances()).toEqual({ ...OPENINGS, Débito: OPENINGS.Débito - 2_500 });
  });

  test("se borra", async () => {
    const { status } = await my.remove(id);

    expect(status).toBe(204);
    expect(await my.balances()).toEqual(OPENINGS);
  });
});

describe("id en la URL", () => {
  const UPPERCASE = "ABCDEF11-1111-4111-8111-111111111111";

  test("en mayúsculas edita el mismo movimiento", async () => {
    await my.create(my.expense({ id: UPPERCASE, cents: 1_000 }));

    const { status } = await my.edit(UPPERCASE, my.expense({ cents: 2_000 }));

    expect(status).toBe(200);
    expect((await my.balances()).Débito).toBe(OPENINGS.Débito - 2_000);
  });

  test("en mayúsculas borra el mismo movimiento", async () => {
    await my.create(my.expense({ id: UPPERCASE }));

    const { status } = await my.remove(UPPERCASE);

    expect(status).toBe(204);
    expect(await my.balances()).toEqual(OPENINGS);
  });

  test.each([
    ["editar", () => my.edit("no-es-uuid", my.expense())],
    ["borrar", () => my.remove("no-es-uuid")],
  ])("si no es UUID responde 404 al %s", async (_, act) => {
    const res = await act();

    expect(res).toMatchObject(failsWith(404, "not_found"));
  });
});
