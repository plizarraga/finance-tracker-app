import type { MovementTotal } from "contract";
import { expect, test } from "vite-plus/test";
import { buildTotal } from "@/features/movements/test/total.factory";
import { spendingOf, sumOf } from "./spending.ts";

const NAMES = new Map([
  ["food", "Comida"],
  ["home", "Casa"],
  ["taxi", "Taxis"],
]);
const spent = (key: string, cents: number): MovementTotal => buildTotal({ key, cents });

test("las categorías van de la que más gastó a la que menos, y las iguales por nombre", () => {
  const totals = [spent("taxi", 100), spent("food", 100), spent("home", 900)];

  const names = spendingOf(totals, undefined, NAMES).map(({ name }) => name);

  expect(names).toEqual(["Casa", "Comida", "Taxis"]);
});

test("las barras se miden contra lo más grande, sea lo gastado o un promedio", () => {
  const before = { totals: [spent("food", 6_000), spent("home", 1_200)], months: 3 };

  const rows = spendingOf([spent("food", 1_000), spent("home", 500)], before, NAMES);

  expect(rows).toEqual([
    { id: "food", name: "Comida", cents: 1_000, average: 2_000, share: 0.5, averageShare: 1 },
    { id: "home", name: "Casa", cents: 500, average: 400, share: 0.25, averageShare: 0.2 },
  ]);
});

test("una categoría sin gastos en los meses anteriores promedia cero", () => {
  const [row] = spendingOf([spent("food", 1_000)], { totals: [], months: 3 }, NAMES);

  expect(row).toMatchObject({ average: 0, averageShare: 0 });
});

test("sin meses anteriores no hay promedio por categoría", () => {
  const [row] = spendingOf([spent("food", 1_000)], undefined, NAMES);

  expect(row).toMatchObject({ average: undefined, averageShare: undefined });
});

test("ingresos, transferencias y ajustes no cuentan como gasto", () => {
  const totals = [
    spent("food", 1_000),
    buildTotal({ type: "income", key: "salary", cents: 5_000 }),
    buildTotal({ type: "transfer", key: null, cents: 7_000 }),
    buildTotal({ type: "adjustment", key: null, cents: -300 }),
  ];

  const rows = spendingOf(totals, undefined, NAMES);

  expect(sumOf(totals, "expense")).toEqual({ cents: 1_000, count: 2 });
  expect(rows.map(({ id }) => id)).toEqual(["food"]);
});
