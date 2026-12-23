import { addDays, movementSchema } from "contract";
import type { MovementBody } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, OPENING, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const ID = "11111111-1111-4111-8111-111111111111";
/** Un id con buena forma que no es de nada. */
const NOTHING = "00000000-0000-4000-8000-000000000000";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
});

test("devuelve el movimiento completo", async () => {
  const expense = my.expense({ name: " Café ", note: "con Leo" });

  const { status, body } = await my.create(expense);

  expect(status).toBe(201);
  expect(movementSchema.parse(body)).toMatchObject({
    ...expense,
    toAccountId: null,
    name: "Café",
    source: "app",
  });
});

describe("repetir el mismo id", () => {
  test("con el mismo contenido devuelve el que ya estaba", async () => {
    const transfer = my.transfer({ id: ID, cents: 2_000, toAccountId: my.cash });
    const first = await my.create(transfer);

    const again = await my.create(transfer);

    expect(again).toEqual({ status: 200, body: first.body });
    expect((await my.balances()).Efectivo).toBe(OPENINGS.Efectivo + 2_000);
  });

  test("dos altas a la vez dejan un solo movimiento", async () => {
    const expense = my.expense({ id: ID, cents: 1_000 });

    const [one, two] = await Promise.all([my.create(expense), my.create(expense)]);

    expect([one.status, two.status]).toEqual(expect.arrayContaining([200, 201]));
    expect((await my.balances()).Débito).toBe(OPENINGS.Débito - 1_000);
  });

  test("sigue valiendo aunque la cuenta se haya archivado después", async () => {
    const expense = my.expense({ id: ID, accountId: my.bank });
    await my.create(expense);
    await my.accounts.archive(my.bank);

    const { status } = await my.create(expense);

    expect(status).toBe(200);
  });

  test.each([{ cents: 2 }, { date: "2026-03-11" }, { name: "Otro" }, { note: "Otra" }])(
    "con %o responde 409 y no cambia nada",
    async (change) => {
      const expense = my.expense({ id: ID });
      const { body } = await my.create(expense);

      const res = await my.create({ ...expense, ...change });

      expect(res).toMatchObject(failsWith(409, "id_already_used"));
      expect((await my.page()).movements).toEqual([body]);
    },
  );
});

describe("fecha más lejana", () => {
  const inDays = (days: number) => addDays(new Date().toISOString().slice(0, 10), days);

  test("acepta mañana, por la zona horaria", async () => {
    const { status } = await my.create(my.expense({ date: inDays(1) }));

    expect(status).toBe(201);
  });

  test("no crea más allá", async () => {
    const res = await my.create(my.expense({ date: inDays(3) }));

    expect(res).toMatchObject(failsWith(422, "date_in_future"));
  });

  test("no edita hacia más allá", async () => {
    const { body } = await my.create(my.expense());

    const res = await my.edit(body.id, my.expense({ date: inDays(3) }));

    expect(res).toMatchObject(failsWith(422, "date_in_future"));
  });
});

test.each<[string, () => MovementBody, number, string]>([
  [
    "una transferencia a la misma cuenta",
    () => my.transfer({ accountId: my.bank, toAccountId: my.bank }),
    422,
    "same_account",
  ],
  [
    "un gasto con categoría de ingreso",
    () => my.expense({ categoryId: my.salary }),
    422,
    "category_kind_mismatch",
  ],
  ["una cuenta que no existe", () => my.expense({ accountId: NOTHING }), 404, "account_not_found"],
  [
    "un destino que no existe",
    () => my.transfer({ toAccountId: NOTHING }),
    404,
    "account_not_found",
  ],
  [
    "una categoría que no existe",
    () => my.expense({ categoryId: NOTHING }),
    404,
    "category_not_found",
  ],
  ["un gasto en cero", () => my.expense({ cents: 0 }), 400, "invalid_request"],
])("rechaza %s", async (_, bodyOf, status, code) => {
  const res = await my.create(bodyOf());

  expect(res).toMatchObject(failsWith(status, code));
});

test("los errores dicen en español qué cuenta y qué hacer", async () => {
  const beforeOpening = my.expense({ accountId: my.bank, date: "2025-12-31" });

  const { body } = await my.create(beforeOpening);

  expect(body.error?.message).toBe(
    `La cuenta «Débito» empieza el ${OPENING}. Elige esa fecha o una posterior.`,
  );
});
