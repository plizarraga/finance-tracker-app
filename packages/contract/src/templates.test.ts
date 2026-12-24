import { describe, expect, test } from "vite-plus/test";
import {
  addDays,
  coveredDate,
  createMovementSchema,
  createTemplateSchema,
  nextDueDate,
  sortTemplates,
  type Template,
} from "./index.ts";
import { buildTemplate } from "./test/index.ts";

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
    const next = nextDueDate(due, months, anchor);

    expect(next).toBe(expected);
  });

  const ANCHORS = Array.from({ length: 31 }, (_, i) => i + 1);
  const STEPS = 60;
  /** Las siguientes 60 fechas desde enero de 2027, cada una sacada de la anterior. */
  const repeat = (months: number, anchor: number) => {
    let date = `2027-01-${String(anchor).padStart(2, "0")}`;
    return Array.from({ length: STEPS }, (_, i) => {
      date = nextDueDate(date, months, anchor);
      return { anchor, date, monthsLater: (i + 1) * months };
    });
  };
  /** Si cae en el mes que toca y en el día elegido o, si el mes no lo tiene, en el último. */
  const isInPlace = ({ anchor, date, monthsLater }: ReturnType<typeof repeat>[number]) => {
    const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
    const isLastDay = addDays(date, 1).endsWith("-01");
    const isInMonth = (year - 2027) * 12 + month - 1 === monthsLater;
    return isInMonth && (day === anchor || (day < anchor && isLastDay));
  };

  test.each([1, 2, 3, 5, 6, 12])(
    "repetirla muchas veces cada %i meses nunca se corre del día elegido ni de mes",
    (months) => {
      const dates = ANCHORS.flatMap((anchor) => repeat(months, anchor));

      const misplaced = dates.filter((due) => !isInPlace(due));

      expect(dates).toHaveLength(ANCHORS.length * STEPS);
      expect(misplaced).toEqual([]);
    },
  );
});

describe("fecha que cumple", () => {
  test.each([
    ["ya tocaba", "2026-12-20", "2026-12-24", "2026-12-20"],
    ["toca hoy", "2026-12-24", "2026-12-24", "2026-12-24"],
    ["falta un día", "2026-12-25", "2026-12-24", "2026-12-25"],
    ["faltan 7 días, y son de otro año", "2027-01-01", "2026-12-25", "2027-01-01"],
    ["faltan 7 días, y son de otro mes", "2027-02-28", "2027-02-21", "2027-02-28"],
    ["faltan 7 días para el 31", "2027-03-31", "2027-03-24", "2027-03-31"],
    ["faltan 8 días", "2027-01-01", "2026-12-24", undefined],
    ["faltan 8 días para el 31", "2027-03-31", "2027-03-23", undefined],
    ["no tiene fecha", null, "2026-12-24", undefined],
  ])("si %s (%s, y hoy es %s), registrarla cumple %s", (_, nextDate, today, expected) => {
    expect(coveredDate(nextDate, today)).toBe(expected);
  });

  test.each([
    ["faltan 8 días", "2027-01-01", "2027-01-01"],
    ["falta casi un año", "2027-12-01", "2027-12-01"],
    ["no tiene fecha", null, undefined],
  ])("si %s y la persona dice que es la siguiente, cuenta como esa", (_, nextDate, expected) => {
    expect(coveredDate(nextDate, "2026-12-24", true)).toBe(expected);
  });
});

describe("orden", () => {
  const TODAY = "2027-01-05";
  const template = (name: string, change: Partial<Template> = {}) =>
    buildTemplate({ name, ...change });
  const due = (nextDate: string) => ({ nextDate, repeatMonths: 1, anchorDay: 5 });
  const templates = [
    template("Zapatos"),
    template("Árbol"),
    template("Usada antes", { lastUsedAt: 1 }),
    template("Usada después", { lastUsedAt: 2 }),
    template("Fijada", { pinned: true }),
    template("Fijada y usada", { pinned: true, lastUsedAt: 1 }),
    template("Mañana", due("2027-01-06")),
    template("Hoy", due(TODAY)),
    template("Atrasada", due("2026-12-05")),
  ];

  test("lo que toca, lo fijado, lo más reciente y el nombre", () => {
    const sorted = sortTemplates(templates, TODAY);

    expect(sorted.map(({ name }) => name)).toEqual([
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
  });

  test("no cambia la lista que recibe", () => {
    const list = [...templates];

    const sorted = sortTemplates(list, TODAY);

    expect(sorted).not.toEqual(templates);
    expect(list).toEqual(templates);
  });
});

describe("esquema de la plantilla", () => {
  const base = { type: "expense", name: "Celular", accountId, categoryId };

  test("solo pide lo indispensable", () => {
    const parsed = createTemplateSchema.parse(base);

    expect(parsed).toEqual({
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
    const { success } = createTemplateSchema.safeParse({ ...base, ...change });

    expect(success).toBe(false);
  });

  test("la fecha y la repetición van juntas", () => {
    const change = { repeatMonths: 12, nextDate: "2027-01-22" };

    const { success } = createTemplateSchema.safeParse({ ...base, ...change });

    expect(success).toBe(true);
  });

  test.each([
    ["2027-02-28", 28],
    ["2027-02-28", 31],
    ["2028-02-29", 30],
    ["2027-04-30", 31],
    ["2027-01-05", 5],
  ])("el %s puede venir del día %i", (nextDate, anchorDay) => {
    const change = { repeatMonths: 1, nextDate, anchorDay };

    const { success } = createTemplateSchema.safeParse({ ...base, ...change });

    expect(success).toBe(true);
  });

  test("el último uso solo viene al restaurar", () => {
    const change = { restore: true, lastUsedAt: 1 };

    const { success } = createTemplateSchema.safeParse({ ...base, ...change });

    expect(success).toBe(true);
  });
});

describe("la plantilla de un movimiento", () => {
  const date = "2027-01-05";
  const expense = { type: "expense", accountId, categoryId, date, cents: 1 };
  const adjustment = { type: "adjustment", accountId, date, cents: 1, note: "Conteo" };

  test.each<[string, unknown]>([
    ["un gasto con plantilla", { ...expense, templateId: accountId }],
    ["y la fecha que tocaba", { ...expense, templateId: accountId, templateDueDate: date }],
    ["un ajuste sin ella", adjustment],
  ])("acepta %s", (_, movement) => {
    const { success } = createMovementSchema.safeParse(movement);

    expect(success).toBe(true);
  });

  test.each<[string, unknown]>([
    ["una fecha sin plantilla", { ...expense, templateDueDate: date }],
    ["un ajuste con plantilla", { ...adjustment, templateId: accountId }],
  ])("no acepta %s", (_, movement) => {
    const { success } = createMovementSchema.safeParse(movement);

    expect(success).toBe(false);
  });
});
