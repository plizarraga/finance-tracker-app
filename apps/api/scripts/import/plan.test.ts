import { idSchema } from "contract";
import { expect, test } from "vite-plus/test";
import type { ImportSource } from "./plan.ts";
import { planOf } from "./plan-of.ts";
import {
  baseRows,
  byText,
  csv,
  expenseRow as row,
  source,
  url,
  withExpenses,
  withFile,
} from "./test-source.ts";

const centsByName = (input: ImportSource) =>
  Object.fromEntries(
    planOf(input)
      .data.movements.filter((m) => m.date === "2026-01-05")
      .map((m) => [m.name, m.cents]),
  );

test("el medio centavo baja en uno y sube en el siguiente, en cada cuenta por separado", () => {
  const input = withExpenses(
    row("a", "$10.005"),
    row("b", "$10.005", { created: "January 5, 2026 9:01 AM" }),
    row("c", "$10.005", { created: "January 5, 2026 9:02 AM" }),
    row("d", "$10.005", { created: "January 5, 2026 9:03 AM" }),
    row("e", "$3.105", { account: "Cartera" }),
    row("f", "$3.105", { account: "Cartera", created: "January 5, 2026 9:01 AM" }),
  );

  const cents = centsByName(input);

  expect(cents).toEqual({ a: 1000, b: 1001, c: 1000, d: 1001, e: 310, f: 311 });
});

test("con medios centavos, la suma del grupo es exacta y cada fila se lista", () => {
  const input = withExpenses(
    row("a", "$10.005"),
    row("b", "$10.005", { created: "January 5, 2026 9:01 AM" }),
  );

  const { csv: totals, review } = planOf(input);

  expect(totals["2026"]?.expense).toEqual({ count: 2, cents: 2_001 });
  expect(review.halfCents).toHaveLength(2);
});

test("un gasto en $0 entra y se lista", () => {
  const input = withExpenses(row("Gratis", "$0.00"));

  const { data, review } = planOf(input);

  expect(data.movements).toContainEqual(
    expect.objectContaining({ name: "Gratis", type: "expense", cents: 0 }),
  );
  expect(review).toMatchObject({ zeros: [{ name: "Gratis" }], omitted: [] });
});

test("un ajuste en $0 se omite y se lista", () => {
  const input = withExpenses(row("Nada", "$0.00", { category: "Ajuste (gasto)" }));

  const { data, review } = planOf(input);

  expect(data.movements.map((m) => m.name)).not.toContain("Nada");
  expect(review).toMatchObject({ zeros: [], omitted: [{ name: "Nada" }] });
});

test("las categorías de ajuste entran con signo y sin categoría", () => {
  const { data } = planOf(source());

  const adjustments = data.movements.filter((m) => m.type === "adjustment");

  expect(adjustments.map((m) => [m.name, m.cents, m.categoryId]).toSorted(byText)).toEqual([
    ["Cuadrar", -200, null],
    ["Cuadrar", 300, null],
  ]);
});

test("la nota viene de Notes, y se dice qué columnas con contenido se descartan", () => {
  const expenses = csv("Name,Category,Account,Amount,Date,Created time,Notes,Debt,Loan", [
    [...row("Con nota", "$1.00"), "la nota", "algo", ""],
    [...row("Sin nota", "$1.00"), "", "", ""],
  ]);
  const input = withFile("2026", "expense", () => expenses);

  const { data, review } = planOf(input);

  expect(data.movements.find((m) => m.name === "Con nota")?.note).toBe("la nota");
  expect(review.droppedColumns).toEqual([
    { file: "2026/expenses2026.csv", column: "Debt", rows: 1 },
  ]);
});

test("los ids no dependen de las URL ni del orden del archivo", () => {
  const before = planOf(source()).data;
  const rows = baseRows();
  rows["2025"]?.expense[0]?.splice(1, 2, url("Casa", "otra"), "Banco Uno");
  rows["2026"]?.expense.reverse();

  const after = planOf(source(rows)).data;

  expect(after.movements).toEqual(before.movements);
});

test("los ids de cuentas, categorías y movimientos son válidos", () => {
  const { data } = planOf(source());

  const ids = [...data.accounts, ...data.categories, ...data.movements].map(({ id }) => id);

  expect(ids).toHaveLength(16);
  expect(ids.map((id) => idSchema.parse(id))).toEqual(ids);
});

test("los ids de un mismo día siguen el orden de creación", () => {
  const input = withExpenses(
    row("tercero", "$1.00", { created: "February 1, 2026 1:00 PM" }),
    row("primero", "$1.00", { created: "January 5, 2026 9:00 AM" }),
    row("segundo", "$1.00", { created: "January 5, 2026 12:30 PM" }),
  );

  const { data } = planOf(input);

  const sameDay = data.movements
    .filter((m) => m.date === "2026-01-05")
    .toSorted((a, b) => byText(a.id, b.id));

  expect(sameDay.map((m) => m.name)).toEqual(["primero", "segundo", "tercero"]);
  expect(sameDay.map((m) => m.id[14])).toEqual(["7", "7", "7"]);
});

test("dos filas idénticas son dos movimientos, y se avisa que pueden ser duplicados", () => {
  const input = withExpenses(
    row("Pan", "$1.00"),
    row("Pan", "$1.00"),
    row("PAN", "$1.00", { category: "Fonda" }),
    row("Pan", "$2.00"),
  );

  const { data, review } = planOf(input);

  const refs = data.movements.map((m) => m.importRef);
  const duplicates = review.duplicates.map((group) => group.map((m) => m.name).toSorted());

  expect(new Set(refs).size).toBe(refs.length);
  expect(duplicates).toEqual([["PAN", "Pan", "Pan"]]);
});
