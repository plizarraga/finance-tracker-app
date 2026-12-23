import { describe, expect, test } from "vite-plus/test";
import {
  addDays,
  createMovementSchema,
  formatCents,
  importedMovementSchema,
  latestMovementDate,
  localDate,
  localDateSchema,
  normalizeText,
  parseCents,
  searchWords,
  updateAccountSchema,
  updateMovementSchema,
} from "./index.ts";

describe("texto", () => {
  test("deja solo palabras, sin mayúsculas ni acentos", () => {
    expect(normalizeText("  Café   de\nOLLA, Piñón ")).toBe("cafe de olla pinon");
    expect(normalizeText("(Ida) Uber/Didi_iCloud+ 10%")).toBe("ida uber didi icloud 10");
    expect(normalizeText("McDonald's, Domino’s")).toBe("mcdonalds dominos");
  });

  test("parte la búsqueda en palabras distintas", () => {
    expect(searchWords(" Pan  dulce PAN ")).toEqual(["pan", "dulce"]);
    expect(searchWords(" ¿? + ")).toEqual([]);
  });
});

describe("dinero", () => {
  test.each([
    ["1,234.50", 123450],
    ["$ 0.07", 7],
    ["19.9", 1990],
    ["1.15", 115],
    ["-20", -2000],
    [".5", 50],
  ])("lee %s como %i centavos", (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  test.each(["", "abc", "1.234", "1.2.3", "-", ".", "12,34", "99999999999999"])(
    "no acepta «%s»",
    (text) => {
      expect(parseCents(text)).toBeNull();
    },
  );

  test.each([
    [123450, "1,234.50"],
    [-7, "-0.07"],
    [0, "0.00"],
    [100000000, "1,000,000.00"],
  ])("escribe %i centavos como %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });
});

describe("fechas", () => {
  test("solo acepta días que existen", () => {
    expect(localDateSchema.safeParse("2028-02-29").success).toBe(true);
    for (const bad of ["2027-02-29", "2027-1-05", "2027-01-05T00:00:00Z", ""]) {
      expect(localDateSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("usa el día del reloj local, no el de UTC", () => {
    expect(localDate(new Date(2027, 0, 1, 23, 59))).toBe("2027-01-01");
    expect(localDate(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
  });

  test("suma días cruzando mes y año", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  test("la fecha más lejana es un día después del de UTC", () => {
    expect(latestMovementDate(new Date("2027-01-31T23:00:00Z"))).toBe("2027-02-01");
  });
});

describe("esquemas", () => {
  const accountId = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const base = { date: "2027-01-05", accountId };
  const accepts = (value: unknown) => createMovementSchema.safeParse(value).success;

  test("cada tipo de movimiento pide lo suyo y no acepta lo de otro", () => {
    expect(accepts({ ...base, type: "expense", cents: 100, categoryId: other })).toBe(true);
    expect(accepts({ ...base, type: "expense", cents: 100 })).toBe(false);
    expect(accepts({ ...base, type: "transfer", cents: 100, toAccountId: other })).toBe(true);
    expect(accepts({ ...base, type: "transfer", cents: 100 })).toBe(false);
    expect(
      accepts({ ...base, type: "transfer", cents: 100, toAccountId: other, categoryId: other }),
    ).toBe(false);
    expect(accepts({ ...base, type: "adjustment", cents: -100, note: "Conteo" })).toBe(true);
  });

  test.each([0, -1, 1.5, 1e15])("un gasto no acepta %d centavos", (cents) => {
    expect(accepts({ ...base, type: "expense", cents, categoryId: other })).toBe(false);
  });

  test("un ajuste no puede ser de cero", () => {
    expect(accepts({ ...base, type: "adjustment", cents: 0, note: "Conteo" })).toBe(false);
  });

  test("un ajuste lleva su motivo, salvo el que viene de la importación", () => {
    const adjustment = { ...base, type: "adjustment", cents: -100 };
    for (const unexplained of [adjustment, { ...adjustment, note: "  " }]) {
      expect(accepts(unexplained)).toBe(false);
      expect(updateMovementSchema.safeParse(unexplained).success).toBe(false);
      expect(importedMovementSchema.safeParse(unexplained).success).toBe(true);
    }
  });

  test("editar una cuenta no rellena lo que no se mandó", () => {
    expect(updateAccountSchema.parse({ name: " Caja " })).toEqual({ name: "Caja" });
  });
});
