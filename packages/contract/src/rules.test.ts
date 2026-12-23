import { describe, expect, test } from "vite-plus/test";
import {
  addDays,
  daysBetween,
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
  test.each([
    ["  Café   de\nOLLA, Piñón ", "cafe de olla pinon"],
    ["(Ida) Uber/Didi_iCloud+ 10%", "ida uber didi icloud 10"],
    ["McDonald's, Domino’s", "mcdonalds dominos"],
  ])("deja solo palabras, sin mayúsculas ni acentos: «%s»", (text, expected) => {
    const normalized = normalizeText(text);

    expect(normalized).toBe(expected);
  });

  test.each([
    ["sin repetir", " Pan  dulce PAN ", ["pan", "dulce"]],
    ["y sin letras ni números no hay ninguna", " ¿? + ", []],
  ])("parte la búsqueda en palabras, %s", (_, text, expected) => {
    const words = searchWords(text);

    expect(words).toEqual(expected);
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
  ])("lee %s como %i centavos", (text, expected) => {
    const cents = parseCents(text);

    expect(cents).toBe(expected);
  });

  test.each(["", "abc", "1.234", "1.2.3", "-", ".", "12,34", "99999999999999"])(
    "no acepta «%s»",
    (text) => {
      const cents = parseCents(text);

      expect(cents).toBeNull();
    },
  );

  test.each([
    [123450, "1,234.50"],
    [-7, "-0.07"],
    [0, "0.00"],
    [100000000, "1,000,000.00"],
  ])("escribe %i centavos como %s", (cents, expected) => {
    const text = formatCents(cents);

    expect(text).toBe(expected);
  });
});

describe("fechas", () => {
  test("acepta el 29 de febrero de un año bisiesto", () => {
    const { success } = localDateSchema.safeParse("2028-02-29");

    expect(success).toBe(true);
  });

  test.each(["2027-02-29", "2027-1-05", "2027-01-05T00:00:00Z", ""])(
    "solo acepta días que existen, y sin hora: no «%s»",
    (date) => {
      const { success } = localDateSchema.safeParse(date);

      expect(success).toBe(false);
    },
  );

  test.each([
    ["al terminar el día", 23, 59],
    ["al empezarlo", 0, 0],
  ])("usa el día del reloj local, no el de UTC: %s", (_, hours, minutes) => {
    const date = localDate(new Date(2027, 0, 1, hours, minutes));

    expect(date).toBe("2027-01-01");
  });

  test.each([
    ["el año", "2026-12-31", 1, "2027-01-01"],
    ["el mes, hacia atrás", "2028-03-01", -1, "2028-02-29"],
  ])("suma días cruzando %s", (_, date, days, expected) => {
    const result = addDays(date, days);

    expect(result).toBe(expected);
  });

  test.each([
    ["el mismo día", "2026-03-10", "2026-03-10", 0],
    ["cruzando el año", "2026-12-31", "2027-01-01", 1],
    ["cruzando un 29 de febrero", "2028-02-28", "2028-03-01", 2],
    ["hacia atrás", "2026-03-10", "2026-03-03", -7],
  ])("cuenta los días entre dos fechas: %s", (_, from, to, expected) => {
    const days = daysBetween(from, to);

    expect(days).toBe(expected);
  });

  test("la fecha más lejana es un día después del de UTC", () => {
    const latest = latestMovementDate(new Date("2027-01-31T23:00:00Z"));

    expect(latest).toBe("2027-02-01");
  });
});

describe("esquemas", () => {
  const accountId = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const base = { date: "2027-01-05", accountId };

  test.each<[string, unknown]>([
    ["un gasto con categoría", { type: "expense", cents: 100, categoryId: other }],
    ["una transferencia con destino", { type: "transfer", cents: 100, toAccountId: other }],
    ["un ajuste con su motivo", { type: "adjustment", cents: -100, note: "Conteo" }],
  ])("acepta %s", (_, content) => {
    const movement: unknown = Object.assign({}, base, content);

    const { success } = createMovementSchema.safeParse(movement);

    expect(success).toBe(true);
  });

  test.each<[string, unknown]>([
    ["un gasto sin categoría", { type: "expense", cents: 100 }],
    ["una transferencia sin destino", { type: "transfer", cents: 100 }],
    [
      "una transferencia con categoría",
      { type: "transfer", cents: 100, toAccountId: other, categoryId: other },
    ],
    ["un gasto de cero", { type: "expense", cents: 0, categoryId: other }],
    ["un gasto negativo", { type: "expense", cents: -1, categoryId: other }],
    ["un gasto con decimales", { type: "expense", cents: 1.5, categoryId: other }],
    ["un gasto enorme", { type: "expense", cents: 1e15, categoryId: other }],
    ["un ajuste de cero", { type: "adjustment", cents: 0, note: "Conteo" }],
  ])("no acepta %s", (_, content) => {
    const movement: unknown = Object.assign({}, base, content);

    const { success } = createMovementSchema.safeParse(movement);

    expect(success).toBe(false);
  });

  test.each<[string, unknown]>([
    ["sin nota", {}],
    ["con la nota en blanco", { note: "  " }],
  ])("un ajuste lleva su motivo, salvo el que viene de la importación: %s", (_, note) => {
    const unexplained: unknown = Object.assign({ ...base, type: "adjustment", cents: -100 }, note);

    const created = createMovementSchema.safeParse(unexplained);
    const updated = updateMovementSchema.safeParse(unexplained);
    const imported = importedMovementSchema.safeParse(unexplained);

    expect(created.success).toBe(false);
    expect(updated.success).toBe(false);
    expect(imported.success).toBe(true);
  });

  test("editar una cuenta no rellena lo que no se mandó", () => {
    const change = updateAccountSchema.parse({ name: " Caja " });

    expect(change).toEqual({ name: "Caja" });
  });
});
