import { describe, expect, test } from "vite-plus/test";
import {
  lastStatementDate,
  shiftStatementDate,
  statementDateOf,
  statementPendingCents,
  suggestPurchases,
} from "./cards.ts";
import { monthEnd, monthLabel } from "./closings.ts";

describe("fecha de corte", () => {
  test.each([
    ["el día del corte entra en ese corte", "2027-01-15", 15, "2027-01-15"],
    ["el día siguiente ya es del otro", "2027-01-16", 15, "2027-02-15"],
    ["cambia de año", "2026-12-29", 28, "2027-01-28"],
    ["febrero, el 28", "2027-02-28", 28, "2027-02-28"],
    ["febrero bisiesto, el 29", "2028-02-29", 28, "2028-03-28"],
    ["el primer día del mes", "2027-01-31", 1, "2027-02-01"],
  ])("%s", (_, date, day, expected) => {
    expect(statementDateOf(date, day)).toBe(expected);
  });

  test("el último ya pasado no incluye el de hoy, que todavía recibe compras", () => {
    expect(lastStatementDate("2027-01-15", 15)).toBe("2026-12-15");
    expect(lastStatementDate("2027-01-16", 15)).toBe("2027-01-15");
    expect(lastStatementDate("2027-03-01", 28)).toBe("2027-02-28");
  });

  test("el anterior y el siguiente cambian de año", () => {
    expect(shiftStatementDate("2026-12-28", 1)).toBe("2027-01-28");
    expect(shiftStatementDate("2027-01-28", -1)).toBe("2026-12-28");
  });
});

describe("compras que explican la diferencia", () => {
  const purchase = (id: string, day: number, cents: number) => ({
    id,
    date: `2027-01-${String(day).padStart(2, "0")}`,
    cents,
  });
  const ids = (purchases: { id: string; date: string; cents: number }[], excess: number) =>
    suggestPurchases(purchases, excess);

  test("prefiere menos compras aunque sean más viejas", () => {
    expect(
      ids([purchase("a", 15, 300), purchase("b", 14, 200), purchase("c", 9, 500)], 500),
    ).toEqual(["c"]);
  });

  test("con la misma cantidad, las más recientes", () => {
    const same = [purchase("a", 10, 500), purchase("b", 15, 500), purchase("c", 12, 500)];
    expect(ids(same, 500)).toEqual(["b"]);
    expect(ids(same, 1_000)).toEqual(["b", "c"]);
  });

  test("combina varias y no se conforma con acercarse", () => {
    const some = [purchase("a", 15, 101), purchase("b", 14, 202), purchase("c", 13, 403)];
    expect(ids(some, 706)).toEqual(["a", "b", "c"]);
    expect(ids(some, 705)).toEqual([]);
    expect(ids([], 100)).toEqual([]);
  });

  test("con cientos de candidatas responde al instante", () => {
    const many = Array.from({ length: 300 }, (_, i) => purchase(`p${i}`, 15, 2 * (i + 1_000)));
    const start = Date.now();
    expect(ids(many, 40_001)).toEqual([]);
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});

test("el mes se nombra completo y termina en su último día", () => {
  expect(monthLabel("2026-12")).toBe("Diciembre de 2026");
  expect(monthEnd("2027-02")).toBe("2027-02-28");
  expect(monthEnd("2028-02")).toBe("2028-02-29");
  expect(monthEnd("2026-12")).toBe("2026-12-31");
});

describe("lo que falta pagar de un corte", () => {
  test.each([
    ["sin comparar, lo registrado menos lo pagado", null, 100_000, 40_000, 60_000],
    ["si el banco pide más, falta la diferencia", 130_000, 100_000, 100_000, 30_000],
    ["si pide menos, con eso ya está pagado", 100_000, 130_000, 100_000, 0],
    ["pagado de más es negativo", 100_000, 100_000, 105_000, -5_000],
    ["en cero no pide nada, aunque haya compras registradas", 0, 20_000, 0, 0],
  ])("%s", (_, bankCents, askedCents, paidCents, expected) => {
    expect(statementPendingCents({ bankCents, askedCents, paidCents })).toBe(expected);
  });
});
