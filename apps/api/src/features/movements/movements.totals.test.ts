import type { MovementTotal } from "contract";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  await my.create(my.expense({ cents: 100, date: "2026-01-10", name: "Uno" }));
  await my.create(my.expense({ cents: 201, date: "2026-02-10", accountId: my.cash }));
  await my.create(my.income({ cents: 1_000, date: "2026-02-11" }));
  await my.create(my.transfer({ cents: 400, date: "2026-02-12" }));
  await my.create(my.adjustment({ cents: -30, date: "2026-02-13" }));
  await my.create(my.adjustment({ cents: 10, date: "2026-02-14" }));
});

const total = (
  type: MovementTotal["type"],
  cents: number,
  count: number,
  averageCents: number,
): MovementTotal => ({ type, cents, count, averageCents, key: null, toAccountId: null });

describe("sumatorias", () => {
  test("separa siempre por tipo; los ajustes nunca entran en gastos o ingresos", async () => {
    const totals = await my.totals({});

    expect(totals).toHaveLength(4);
    expect(totals).toEqual(
      expect.arrayContaining([
        total("expense", 100 + 201, 2, 151),
        total("income", 1_000, 1, 1_000),
        total("transfer", 400, 1, 400),
        total("adjustment", -30 + 10, 2, -10),
      ]),
    );
  });

  test("por mes", async () => {
    const totals = await my.totals({ groupBy: "month", type: "expense" });

    expect(totals).toHaveLength(2);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 100, 1, 100), key: "2026-01" },
        { ...total("expense", 201, 1, 201), key: "2026-02" },
      ]),
    );
  });

  test("por categoría", async () => {
    const totals = await my.totals({ groupBy: "category", from: "2026-02-01" });

    expect(totals).toHaveLength(4);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 201, 1, 201), key: my.food },
        { ...total("income", 1_000, 1, 1_000), key: my.salary },
        total("transfer", 400, 1, 400),
        total("adjustment", -20, 2, -10),
      ]),
    );
  });

  test("por cuenta, una transferencia cuenta una vez y dice hacia dónde fue", async () => {
    const totals = await my.totals({ groupBy: "account" });

    expect(totals).toHaveLength(5);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 100, 1, 100), key: my.bank },
        { ...total("expense", 201, 1, 201), key: my.cash },
        { ...total("income", 1_000, 1, 1_000), key: my.bank },
        { ...total("transfer", 400, 1, 400), key: my.bank, toAccountId: my.cash },
        { ...total("adjustment", -20, 2, -10), key: my.bank },
      ]),
    );
  });

  test.each<[string, () => Record<string, string>, MovementTotal[]]>([
    ["búsqueda", () => ({ q: "uno gasto" }), [total("expense", 100, 1, 100)]],
    [
      "cuenta",
      () => ({ accountId: my.cash }),
      [total("expense", 201, 1, 201), total("transfer", 400, 1, 400)],
    ],
    ["categoría", () => ({ categoryId: my.salary }), [total("income", 1_000, 1, 1_000)]],
    ["fecha", () => ({ from: "2027-01-01" }), []],
  ])("filtra como la lista: por %s", async (_, queryOf, expected) => {
    const totals = await my.totals(queryOf());

    expect(totals).toHaveLength(expected.length);
    expect(totals).toEqual(expect.arrayContaining(expected));
  });
});
