import type { MovementTotal, MovementType } from "contract";
import { expect, test } from "vite-plus/test";
import { monthsOf, summarize } from "./summary.ts";

const total = (
  type: MovementType,
  count: number,
  cents: number,
  averageCents = cents,
  key: string | null = null,
): MovementTotal => ({ type, count, cents, averageCents, key, toAccountId: null });

test("el total grande es el de gastos y la frase trae el promedio", () => {
  expect(summarize([total("expense", 6, 398000, 66333)], "diciembre")).toEqual({
    type: "expense",
    cents: 398000,
    phrase: "6 gastos en diciembre, $663.33 en promedio",
    others: undefined,
  });
});

test("uno solo va en singular y sin promedio", () => {
  expect(summarize([total("expense", 1, 5000)], "2026")?.phrase).toBe("1 gasto en 2026");
});

test("los otros tipos van aparte, cada uno con su suma", () => {
  const summary = summarize(
    [total("transfer", 1, 5000), total("income", 2, 30000, 15000), total("expense", 3, 900, 300)],
    "diciembre",
  );
  expect(summary?.cents).toBe(900);
  expect(summary?.others).toBe("También hay 2 ingresos por $300.00 y 1 transferencia por $50.00");
});

test("sin gastos manda el ingreso, y sin ingresos la transferencia", () => {
  const income = total("income", 1, 100);
  const transfer = total("transfer", 2, 400, 200);
  expect(summarize([transfer, income], "2026")?.type).toBe("income");
  expect(summarize([transfer], "2026")?.phrase).toBe("2 transferencias en 2026, $2.00 en promedio");
});

test("si solo hay ajustes, se dice con su signo", () => {
  expect(summarize([total("adjustment", 1, -2500)], "2026")).toMatchObject({
    cents: -2500,
    phrase: "1 ajuste en 2026",
  });
});

test("sin movimientos no hay resumen", () => {
  expect(summarize([], "2026")).toBeUndefined();
});

test("el año trae un renglón por mes del tipo principal, del más nuevo al más viejo", () => {
  const months = monthsOf(
    [
      total("expense", 2, 100, 50, "2026-03"),
      total("income", 1, 999, 999, "2026-04"),
      total("expense", 1, 300, 300, "2026-10"),
    ],
    "expense",
  );
  expect(months).toEqual([
    { month: "2026-10", name: "Octubre", count: "1 gasto", cents: 300 },
    { month: "2026-03", name: "Marzo", count: "2 gastos", cents: 100 },
  ]);
});
