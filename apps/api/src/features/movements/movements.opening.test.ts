import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { importMovements } from "./test/import-movements.ts";
import { createLedger, type Ledger, type Openings } from "./test/ledger.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
/** Desde cuándo cuenta Débito. Las otras dos, desde el 1 de enero. */
const FROM = "2026-03-01";
const REJECTED = failsWith(422, "opening_date_has_movements");

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  await my.accounts.edit(my.bank, { openingDate: FROM });
});

describe("cambiar la apertura", () => {
  test("no pasa a una fecha posterior si deja fuera movimientos vigentes", async () => {
    await my.create(my.expense({ accountId: my.bank, date: "2026-03-10", cents: 1_000 }));

    const res = await my.accounts.edit(my.bank, { openingDate: "2026-03-11" });

    expect(res).toMatchObject(REJECTED);
    expect((await my.balances()).Débito).toBe(OPENINGS.Débito - 1_000);
  });

  test("no pasa a una fecha anterior si mete movimientos del histórico", async () => {
    const { bank: accountId, food: categoryId } = my;
    await importMovements(env.DB, my.client.userId, [
      { type: "expense", date: "2026-02-10", cents: 700, accountId, categoryId },
    ]);

    const res = await my.accounts.edit(my.bank, { openingDate: "2026-02-10" });

    expect(res).toMatchObject(REJECTED);
    expect((await my.balances()).Débito).toBe(OPENINGS.Débito);
  });

  test("cuentan también las transferencias que recibe", async () => {
    await my.create(my.transfer({ toAccountId: my.cash, date: "2026-03-10", cents: 2_000 }));

    const res = await my.accounts.edit(my.cash, { openingDate: "2026-03-11" });

    expect(res).toMatchObject(REJECTED);
    expect((await my.balances()).Efectivo).toBe(OPENINGS.Efectivo + 2_000);
  });

  test.each([
    ["hasta el mismo día del primero", FROM, "2026-03-10"],
    ["a una fecha anterior", "2026-03-10", "2026-01-15"],
    ["a una posterior", "2026-01-15", FROM],
  ])("sin movimientos en medio sí se mueve %s", async (_, from, openingDate) => {
    await my.accounts.edit(my.bank, { openingDate: from });
    await my.create(my.expense({ accountId: my.bank, date: "2026-03-10", cents: 1_000 }));

    const res = await my.accounts.edit(my.bank, { openingDate });

    expect(res).toMatchObject({
      status: 200,
      body: { openingDate, balanceCents: OPENINGS.Débito - 1_000 },
    });
  });

  test("los movimientos de otra cuenta no estorban", async () => {
    await my.create(my.expense({ accountId: my.card, date: "2026-02-10" }));

    const { status } = await my.accounts.edit(my.bank, { openingDate: "2026-02-01" });

    expect(status).toBe(200);
  });

  test("el monto de apertura se puede corregir aunque haya movimientos", async () => {
    await my.create(my.expense({ accountId: my.bank, cents: 1_000 }));

    const res = await my.accounts.edit(my.bank, { openingCents: 50_000, openingDate: FROM });

    expect(res).toMatchObject({ status: 200, body: { balanceCents: 50_000 - 1_000 } });
  });

  describe("rechazado", () => {
    const change = { name: "Nómina", openingCents: 1, openingDate: "2026-04-01" };
    beforeEach(async () => {
      await my.create(
        my.expense({ name: "Compra", accountId: my.bank, date: "2026-03-10", cents: 1_000 }),
      );
    });

    test("no aplica nada de lo que venía", async () => {
      const res = await my.accounts.edit(my.bank, change);

      expect(res).toMatchObject(REJECTED);
      expect(await my.balances()).toEqual({ ...OPENINGS, Débito: OPENINGS.Débito - 1_000 });
    });

    test("no cambia las búsquedas", async () => {
      await my.accounts.edit(my.bank, change);

      const byNewName = await my.names({ q: "nomina" });
      const byOldName = await my.names({ q: "debito" });

      expect(byNewName).toEqual([]);
      expect(byOldName).toEqual(["Compra"]);
    });

    test("dice en español qué lo impide y qué hacer", async () => {
      const { body } = await my.accounts.edit(my.bank, change);

      expect(body.error?.message).toBe(
        "La cuenta «Débito» tiene movimientos desde el 1 de marzo de 2026 y antes del 1 de abril de 2026: cambiar su apertura alteraría el saldo. Elige una fecha que no deje movimientos en medio.",
      );
    });
  });

  test("un nombre repetido se sigue distinguiendo", async () => {
    const change = { name: "Efectivo", openingDate: "2026-02-01" };

    const res = await my.accounts.edit(my.bank, change);

    expect(res).toMatchObject(failsWith(409, "account_name_taken"));
  });
});
