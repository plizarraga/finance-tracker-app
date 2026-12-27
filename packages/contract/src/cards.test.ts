import { describe, expect, test } from "vite-plus/test";
import {
  availableCredit,
  minimumPaymentError,
  statementDueDate,
  lastStatementDate,
  minimumPendingCents,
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
    const statementDate = statementDateOf(date, day);

    expect(statementDate).toBe(expected);
  });

  test.each([
    ["no incluye el de hoy, que todavía recibe compras", "2027-01-15", 15, "2026-12-15"],
    ["al día siguiente ya es ese", "2027-01-16", 15, "2027-01-15"],
    ["a principios de mes es el del anterior", "2027-03-01", 28, "2027-02-28"],
  ])("el último ya pasado: %s", (_, today, day, expected) => {
    const last = lastStatementDate(today, day);

    expect(last).toBe(expected);
  });

  test.each([
    ["siguiente", "2026-12-28", 1, "2027-01-28"],
    ["anterior", "2027-01-28", -1, "2026-12-28"],
  ])("el %s cambia de año", (_, date, months, expected) => {
    const shifted = shiftStatementDate(date, months);

    expect(shifted).toBe(expected);
  });
});

describe("compras que explican la diferencia", () => {
  const purchase = (id: string, day: number, cents: number) => ({
    id,
    date: `2027-01-${String(day).padStart(2, "0")}`,
    cents,
  });

  test("prefiere menos compras aunque sean más viejas", () => {
    const purchases = [purchase("a", 15, 300), purchase("b", 14, 200), purchase("c", 9, 500)];

    const suggested = suggestPurchases(purchases, 500);

    expect(suggested).toEqual(["c"]);
  });

  test.each([
    ["una", 500, ["b"]],
    ["dos", 1_000, ["b", "c"]],
  ])("con la misma cantidad, las más recientes: %s", (_, excess, expected) => {
    const purchases = [purchase("a", 10, 500), purchase("b", 15, 500), purchase("c", 12, 500)];

    const suggested = suggestPurchases(purchases, excess);

    expect(suggested).toEqual(expected);
  });

  test("las del mismo día se quedan en el orden en que llegan", () => {
    const purchases = [purchase("a", 15, 500), purchase("b", 15, 500)];

    const suggested = suggestPurchases(purchases, 500);

    expect(suggested).toEqual(["a"]);
  });

  test.each([
    ["combina varias", 706, ["a", "b", "c"]],
    ["no se conforma con acercarse", 705, []],
  ])("%s", (_, excess, expected) => {
    const purchases = [purchase("a", 15, 101), purchase("b", 14, 202), purchase("c", 13, 403)];

    const suggested = suggestPurchases(purchases, excess);

    expect(suggested).toEqual(expected);
  });

  test("sin compras no sugiere nada", () => {
    const suggested = suggestPurchases([], 100);

    expect(suggested).toEqual([]);
  });

  test("con cientos de candidatas responde al instante", () => {
    const many = Array.from({ length: 300 }, (_, i) => purchase(`p${i}`, 15, 2 * (i + 1_000)));
    const start = Date.now();

    const suggested = suggestPurchases(many, 40_001);
    const elapsed = Date.now() - start;

    expect(suggested).toEqual([]);
    expect(elapsed).toBeLessThan(1_000);
  });
});

test("el mes se nombra completo", () => {
  const label = monthLabel("2026-12");

  expect(label).toBe("Diciembre de 2026");
});

test.each([
  ["2027-02", "2027-02-28"],
  ["2028-02", "2028-02-29"],
  ["2026-12", "2026-12-31"],
])("%s termina en su último día", (month, expected) => {
  const end = monthEnd(month);

  expect(end).toBe(expected);
});

describe("lo que falta pagar de un corte", () => {
  test.each([
    ["sin comparar, lo registrado menos lo pagado", null, 100_000, 40_000, 60_000],
    ["si el banco pide más, falta la diferencia", 130_000, 100_000, 100_000, 30_000],
    ["si pide menos, con eso ya está pagado", 100_000, 130_000, 100_000, 0],
    ["pagado de más es negativo", 100_000, 100_000, 105_000, -5_000],
    ["en cero no pide nada, aunque haya compras registradas", 0, 20_000, 0, 0],
  ])("%s", (_, bankCents, askedCents, paidCents, expected) => {
    const pending = statementPendingCents({ bankCents, askedCents, paidCents });

    expect(pending).toBe(expected);
  });
});

describe("lo que falta del pago mínimo", () => {
  test.each([
    ["sin pagos, es completo", 420, 0, 420],
    ["un pago parcial lo baja", 420, 419, 1],
    ["ya cubierto, no se pide", 420, 420, null],
    ["pagado de más, tampoco", 420, 8_450, null],
    ["sin capturar, no se inventa", null, 0, null],
  ])("%s", (_, minimumCents, paidCents, expected) => {
    const pending = minimumPendingCents({ minimumCents, paidCents });

    expect(pending).toBe(expected);
  });
});

describe("lo disponible del límite", () => {
  test.each([
    ["es el límite menos lo que se debe", 100_000, 30_000, 70_000],
    ["con saldo a favor pasa del límite", 100_000, -5_000, 105_000],
    ["pasada del límite es negativo", 100_000, 105_000, -5_000],
    ["sin límite no se sabe", null, 30_000, null],
  ])("%s", (_, limitCents, owedCents, expected) => {
    const available = availableCredit(limitCents, owedCents);

    expect(available).toBe(expected);
  });
});

test.each([
  ["la del banco", { dueDate: "2026-12-28" }, "2026-12-28"],
  ["sin comparar, la que se supone", null, "2026-12-31"],
])("la fecha límite es %s", (_, captured, expected) => {
  const dueDate = statementDueDate({ captured, suggestedDueDate: "2026-12-31" });

  expect(dueDate).toBe(expected);
});

test.each([
  ["cabe", 42_000, 845_000, null],
  ["puede ser todo lo que pide", 845_000, 845_000, null],
  ["sin mínimo no hay nada que revisar", null, 0, null],
  [
    "no pasa de lo que pide",
    845_001,
    845_000,
    "El pago mínimo no puede pasar de lo que pide el banco: $8,450.00.",
  ],
  ["no existe si no pide nada", 1, 0, "Si el banco no pide nada, no hay pago mínimo. Quítalo."],
  ["ni con saldo a favor", 1, -500, "Si el banco no pide nada, no hay pago mínimo. Quítalo."],
])("el pago mínimo %s", (_, minimumCents, bankCents, expected) => {
  const error = minimumPaymentError(minimumCents, bankCents);

  expect(error).toBe(expected);
});
