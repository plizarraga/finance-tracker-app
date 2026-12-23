import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { importMovements } from "./test/import-movements.ts";
import { createLedger, type Ledger, OPENING, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
/** El día antes de que empiecen las cuentas del libro. */
const BEFORE = "2025-12-31";
/** La apertura de una cuenta que empieza después que las del libro. */
const LATER = "2026-06-01";
const OLD = { id: "11111111-1111-4111-8111-111111111111", name: "Viejo", cents: 700 };

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  const { bank: accountId, cash: toAccountId, food: categoryId } = my;
  await importMovements(env.DB, my.client.userId, [
    { ...OLD, type: "expense", date: BEFORE, accountId, categoryId },
    { type: "transfer", date: BEFORE, cents: 900, accountId, toAccountId },
    { type: "adjustment", date: BEFORE, cents: 50, accountId },
    { type: "expense", date: BEFORE, cents: 0, accountId, categoryId },
  ]);
});

describe("historia anterior a la apertura", () => {
  test("importada no cambia ningún saldo", async () => {
    const balances = await my.balances();

    expect(balances).toEqual(OPENINGS);
  });

  test("importada sí aparece en la lista y en las sumas", async () => {
    const { movements } = await my.page();
    const totals = await my.totals({ type: "expense" });

    expect(movements).toHaveLength(4);
    expect(totals).toMatchObject([{ cents: OLD.cents, count: 2 }]);
  });

  test("no se crea un gasto en ella", async () => {
    const res = await my.create(my.expense({ date: BEFORE }));

    expect(res).toMatchObject(failsWith(422, "date_before_opening"));
    expect(await my.balances()).toEqual(OPENINGS);
  });

  test.each([
    ["el origen", (newer: string) => my.transfer({ accountId: newer, date: OPENING })],
    ["el destino", (newer: string) => my.transfer({ toAccountId: newer, date: OPENING })],
  ])("no se crea una transferencia anterior a la apertura de %s", async (_, bodyWith) => {
    const newer = await my.account("Nueva", { openingDate: LATER });

    const res = await my.create(bodyWith(newer));

    expect(res).toMatchObject(failsWith(422, "date_before_opening"));
    expect(await my.balances()).toEqual({ ...OPENINGS, Nueva: 0 });
  });

  test.each([
    ["a una fecha vigente", () => my.expense({ date: OPENING })],
    ["sin cambiar su fecha", () => my.expense({ date: BEFORE })],
    ["a otra cuenta", () => my.expense({ date: OPENING, accountId: my.cash })],
  ])("no se edita %s", async (_, bodyOf) => {
    const res = await my.edit(OLD.id, bodyOf());

    expect(res).toMatchObject(failsWith(422, "movement_read_only"));
    expect(await my.balances()).toEqual(OPENINGS);
    expect(await my.names({ q: "viejo" })).toEqual([OLD.name]);
  });

  test("no se borra", async () => {
    const res = await my.remove(OLD.id);

    expect(res).toMatchObject(failsWith(422, "movement_read_only"));
    expect(await my.balances()).toEqual(OPENINGS);
    expect(await my.names({ q: "viejo" })).toEqual([OLD.name]);
  });

  test("dice en español desde cuándo cuenta y qué ya no se puede", async () => {
    const { body } = await my.remove(OLD.id);

    expect(body.error?.message).toBe(
      "Este movimiento es anterior al 1 de enero de 2026, cuando empieza la cuenta «Débito»: ya no se puede cambiar ni borrar.",
    );
  });

  describe("una transferencia anterior solo a la apertura de su destino", () => {
    const RECEIVED = { id: "22222222-2222-4222-8222-222222222222", cents: 900 };
    const balances = { ...OPENINGS, Débito: OPENINGS.Débito - RECEIVED.cents, Nueva: 0 };
    let newer: string;
    beforeEach(async () => {
      newer = await my.account("Nueva", { openingDate: LATER, openingCents: 0 });
      await importMovements(env.DB, my.client.userId, [
        { ...RECEIVED, type: "transfer", date: OPENING, accountId: my.bank, toAccountId: newer },
      ]);
    });

    test("no se edita, ni a una fecha vigente", async () => {
      const res = await my.edit(RECEIVED.id, my.transfer({ date: LATER, toAccountId: newer }));

      expect(res).toMatchObject(failsWith(422, "movement_read_only"));
      expect(await my.balances()).toEqual(balances);
    });

    test("no se borra", async () => {
      const res = await my.remove(RECEIVED.id);

      expect(res).toMatchObject(failsWith(422, "movement_read_only"));
      expect(await my.balances()).toEqual(balances);
    });
  });

  test.each([
    ["por fecha", () => ({ date: BEFORE })],
    ["por cuenta", (newer: string) => ({ accountId: newer })],
  ])("un movimiento vigente no se puede mandar a esa historia %s", async (_, changeWith) => {
    const newer = await my.account("Nueva", { openingDate: LATER });
    const current = my.expense({ date: OPENING, cents: 1_000 });
    const { body } = await my.create(current);

    const res = await my.edit(body.id, { ...current, ...changeWith(newer) });

    expect(res).toMatchObject(failsWith(422, "date_before_opening"));
    expect(await my.balances()).toEqual({ ...OPENINGS, Débito: OPENINGS.Débito - 1_000, Nueva: 0 });
  });
});
