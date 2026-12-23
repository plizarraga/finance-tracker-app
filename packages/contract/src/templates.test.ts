import { describe, expect, test } from "vite-plus/test";
import {
  addDays,
  createMovementSchema,
  createTemplateSchema,
  nextDueDate,
  sortTemplates,
  type Template,
} from "./index.ts";

const accountId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";

describe("siguiente fecha", () => {
  test.each([
    ["2027-01-22", 1, 22, "2027-02-22"],
    ["2027-01-31", 1, 31, "2027-02-28"],
    ["2028-01-31", 1, 31, "2028-02-29"],
    ["2027-02-28", 1, 31, "2027-03-31"],
    ["2027-03-31", 1, 31, "2027-04-30"],
    ["2027-02-28", 1, 28, "2027-03-28"],
    ["2027-12-15", 1, 15, "2028-01-15"],
    ["2027-08-31", 6, 31, "2028-02-29"],
    ["2027-11-30", 1, 30, "2027-12-30"],
    ["2027-03-10", 12, 10, "2028-03-10"],
    ["2028-02-29", 12, 29, "2029-02-28"],
    ["2031-02-28", 12, 29, "2032-02-29"],
  ])("después de %s, cada %i meses el día %i, toca %s", (due, months, anchor, expected) => {
    expect(nextDueDate(due, months, anchor)).toBe(expected);
  });

  test("repetirla muchas veces nunca se corre del día elegido ni de mes", () => {
    for (let anchor = 1; anchor <= 31; anchor++) {
      for (const months of [1, 2, 3, 5, 6, 12]) {
        let date = `2027-01-${String(anchor).padStart(2, "0")}`;
        for (let step = 1; step <= 60; step++) {
          date = nextDueDate(date, months, anchor);
          const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
          expect((year - 2027) * 12 + month - 1).toBe(step * months);
          // Es el día elegido o, si el mes no lo tiene, el último.
          const isLastDay = addDays(date, 1).endsWith("-01");
          expect(day === anchor || (day < anchor && isLastDay)).toBe(true);
        }
      }
    }
  });
});

describe("orden", () => {
  const template = (name: string, change: Partial<Template> = {}): Template => ({
    id: accountId,
    type: "expense",
    name,
    cents: null,
    accountId,
    toAccountId: null,
    categoryId,
    note: "",
    pinned: false,
    lastUsedAt: null,
    repeatMonths: null,
    anchorDay: null,
    nextDate: null,
    ...change,
  });
  const due = (nextDate: string) => ({ nextDate, repeatMonths: 1, anchorDay: 5 });

  test("lo que toca, lo fijado, lo más reciente y el nombre", () => {
    const templates = [
      template("Zapatos"),
      template("Árbol"),
      template("Usada antes", { lastUsedAt: 1 }),
      template("Usada después", { lastUsedAt: 2 }),
      template("Fijada", { pinned: true }),
      template("Fijada y usada", { pinned: true, lastUsedAt: 1 }),
      template("Mañana", due("2027-01-06")),
      template("Hoy", due("2027-01-05")),
      template("Atrasada", due("2026-12-05")),
    ];
    const before = [...templates];
    expect(sortTemplates(templates, "2027-01-05").map((t) => t.name)).toEqual([
      "Atrasada",
      "Hoy",
      "Fijada y usada",
      "Fijada",
      "Usada después",
      "Usada antes",
      "Árbol",
      "Mañana",
      "Zapatos",
    ]);
    expect(templates).toEqual(before);
  });
});

describe("esquemas", () => {
  const base = { type: "expense", name: "Celular", accountId, categoryId };
  const accepts = (change: object) =>
    createTemplateSchema.safeParse({ ...base, ...change }).success;

  test("solo pide lo indispensable", () => {
    expect(createTemplateSchema.parse(base)).toEqual({
      ...base,
      cents: null,
      note: "",
      pinned: false,
      repeatMonths: null,
      nextDate: null,
    });
  });

  test.each([
    { name: " " },
    { cents: 0 },
    { type: "adjustment" },
    { repeatMonths: 1 },
    { nextDate: "2027-01-22" },
    { repeatMonths: 0, nextDate: "2027-01-22" },
    { repeatMonths: 1, nextDate: "9999-12-31" },
    { anchorDay: 5 },
    { repeatMonths: 1, nextDate: "2027-02-28", anchorDay: 27 },
    { repeatMonths: 1, nextDate: "2027-02-27", anchorDay: 31 },
    { repeatMonths: 1, nextDate: "2027-01-31", anchorDay: 32 },
    { lastUsedAt: 1 },
    { toAccountId: accountId },
  ])("no acepta %o", (change) => {
    expect(accepts(change)).toBe(false);
  });

  test("la fecha y la repetición van juntas", () => {
    expect(accepts({ repeatMonths: 12, nextDate: "2027-01-22" })).toBe(true);
  });

  test.each([
    ["2027-02-28", 28],
    ["2027-02-28", 31],
    ["2028-02-29", 30],
    ["2027-04-30", 31],
    ["2027-01-05", 5],
  ])("el %s puede venir del día %i", (nextDate, anchorDay) => {
    expect(accepts({ repeatMonths: 1, nextDate, anchorDay })).toBe(true);
  });

  test("el último uso solo viene al restaurar", () => {
    expect(accepts({ restore: true, lastUsedAt: 1 })).toBe(true);
  });

  test("un movimiento acepta plantilla, pero no una fecha sin ella ni en un ajuste", () => {
    const { name: _, ...content } = base;
    const movement = { ...content, date: "2027-01-05", cents: 1 };
    const valid = (change: object) =>
      createMovementSchema.safeParse({ ...movement, ...change }).success;
    expect(valid({ templateId: accountId })).toBe(true);
    expect(valid({ templateId: accountId, templateDueDate: "2027-01-05" })).toBe(true);
    expect(valid({ templateDueDate: "2027-01-05" })).toBe(false);
    const { categoryId: _category, ...rest } = movement;
    const adjustment = { ...rest, type: "adjustment", note: "Conteo" };
    const validAdjustment = (value: object) => createMovementSchema.safeParse(value).success;
    expect(validAdjustment(adjustment)).toBe(true);
    expect(validAdjustment({ ...adjustment, templateId: accountId })).toBe(false);
  });
});
