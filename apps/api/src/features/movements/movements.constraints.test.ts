import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { importMovements } from "./test/import-movements.ts";
import type { ImportedMovement } from "./test/imported-movement.factory.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

type Change = Partial<ImportedMovement>;

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

/** Escribe directo en la base un gasto válido con `change`. */
const insert = (change: Change) => {
  const { bank: accountId, food: categoryId } = my;
  const expense = { type: "expense" as const, date: "2026-03-01", cents: 1, accountId, categoryId };
  return importMovements(env.DB, my.client.userId, [{ ...expense, ...change }]);
};

test.each<[string, () => Change, string]>([
  ["transferencia sin destino", () => ({ type: "transfer", categoryId: null }), "to_account"],
  ["gasto con destino", () => ({ toAccountId: my.cash }), "to_account"],
  ["gasto sin categoría", () => ({ categoryId: null }), "category"],
  ["ajuste con categoría", () => ({ type: "adjustment" }), "category"],
  ["categoría de otro tipo", () => ({ type: "income" }), "FOREIGN KEY"],
  ["gasto negativo", () => ({ cents: -1 }), "cents"],
  ["ajuste de cero", () => ({ type: "adjustment", categoryId: null, cents: 0 }), "cents"],
  ["centavos con decimales", () => ({ cents: 1.5 }), "cents"],
  ["fecha que no existe", () => ({ date: "2026-02-30" }), "date"],
])("la base rechaza %s", async (_, changeOf, message) => {
  const change = changeOf();

  const insertion = insert(change);

  await expect(insertion).rejects.toThrow(message);
});

test("una referencia de importación no entra dos veces", async () => {
  const { bank: accountId } = my;
  const row = { type: "adjustment", date: "2025-12-31", cents: 1, accountId } as const;
  const repeated = { ...row, importRef: "a1" };

  const insertion = importMovements(env.DB, my.client.userId, [repeated, repeated]);

  await expect(insertion).rejects.toThrow("UNIQUE");
});

describe("la base solo deja referenciar lo propio", () => {
  let other: Ledger;
  beforeEach(async () => {
    other = await createLedger(await signedInClient("beto"));
  });

  test.each<[string, () => Change]>([
    ["la cuenta", () => ({ accountId: other.bank })],
    ["la categoría", () => ({ categoryId: other.food })],
  ])("rechaza %s de otra persona", async (_, changeOf) => {
    const change = changeOf();

    const insertion = insert(change);

    await expect(insertion).rejects.toThrow("FOREIGN KEY");
  });

  test("acepta la cuenta y la categoría propias", async () => {
    const own = { accountId: my.bank, categoryId: my.food };

    await insert(own);

    expect((await my.page()).movements).toMatchObject([own]);
  });
});
