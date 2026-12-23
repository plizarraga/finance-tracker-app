import type { ImportConfig, TemplateEntry } from "./config.ts";
import type { CsvType, ImportSource } from "./plan.ts";

/** Una exportación inventada: cada prueba cambia solo lo que le interesa. */

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
export const csv = (header: string, rows: string[][]) =>
  `\uFEFF${[header, ...rows.map((row) => row.map(cell).join(","))].join("\r\n")}\r\n`;

export const EXPENSES = "Name,Category,Account,Amount,Date,Created time";
export const INCOMES = "Name,Source,Account,Amount,Date,Created time";
export const TRANSFERS = "Name,Transfer From,Transfer To,Amount,Date,Created time";

const count = (n: number, cents: number) => ({ count: n, cents });

type AccountEntry = ImportConfig["accounts"][number];
type CategoryEntry = ImportConfig["categories"][number];

export const baseConfig = (): ImportConfig => ({
  timeZone: "America/Tijuana",
  accounts: [
    account("Nómina", { openingCents: 100_000, from: ["Banco Uno"] }),
    account("Cartera", { kind: "cash", openingCents: 20_000, sortOrder: 1, from: ["Cartera"] }),
    account("Plástico", { kind: "credit", openingCents: -5_000, sortOrder: 2, from: ["Plástico"] }),
  ],
  categories: [
    category("Comer fuera", { from: ["Fonda, Antojo", "Fonda"] }),
    category("Casa", { essential: true, from: ["Casa"] }),
    category("Sueldo", { kind: "income", from: ["Sueldo"] }),
  ],
  adjustmentCategories: { expense: ["Ajuste (gasto)"], income: ["Ajuste (ingreso)"] },
  extra: [],
  expected: {
    totals: {
      "2025": { expense: count(2, 30_050), income: count(1, 50_000), transfer: count(1, 10_000) },
      "2026": { expense: count(3, 9_200), income: count(2, 60_300), transfer: count(1, 15_000) },
    },
    balances: { Nómina: 137_000, Cartera: 34_300, Plástico: -5_200 },
  },
});

export const account = (name: string, change: Partial<AccountEntry> = {}): AccountEntry => ({
  name,
  kind: "checking",
  openingCents: 0,
  openingDate: "2026-01-01",
  earnsYield: false,
  sortOrder: 0,
  limits: [],
  archived: false,
  from: [],
  ...change,
});

export const category = (name: string, change: Partial<CategoryEntry> = {}): CategoryEntry => ({
  name,
  kind: "expense",
  essential: false,
  archived: false,
  from: [],
  ...change,
});

/** Una plantilla de `plantillas.json`. */
export const templateEntry = (change: Partial<TemplateEntry> = {}): TemplateEntry => ({
  key: "renta",
  type: "expense",
  name: "RENTA",
  cents: null,
  account: "Nómina",
  toAccount: null,
  category: "Casa",
  note: "",
  pinned: true,
  repeatMonths: 1,
  nextDate: "2027-01-31",
  ...change,
});

export const url = (name: string, id = "a1") => `${name} (https://www.notion.so/x-${id}?pvs=21)`;

export const baseRows = (): Record<string, Record<CsvType, string[][]>> => ({
  "2025": {
    expense: [
      [
        "Renta",
        url("Casa"),
        url("Banco Uno"),
        "$300.00",
        "December 1, 2025",
        "December 1, 2025 9:00 AM",
      ],
      ["Café", "Fonda, Antojo", "Cartera", "$0.50", "December 2, 2025", "December 2, 2025 9:00 AM"],
    ],
    income: [
      [
        "Quincena",
        "Sueldo",
        "Banco Uno",
        "$500.00",
        "December 15, 2025",
        "December 15, 2025 9:00 AM",
      ],
    ],
    transfer: [
      [
        "Retiro",
        "Banco Uno",
        "Cartera",
        "$100.00",
        "December 16, 2025",
        "December 16, 2025 9:00 AM",
      ],
    ],
  },
  "2026": {
    expense: [
      [
        "Café",
        `Untitled (https://www.notion.so/u), ${url("Fonda, Antojo")}`,
        "Cartera",
        "$10.00",
        "January 2, 2026",
        "January 2, 2026 9:00 AM",
      ],
      ["Renta", "Casa", "Banco Uno", "$80.00", "January 3, 2026", "January 3, 2026 9:00 AM"],
      [
        "Cuadrar",
        "Ajuste (gasto)",
        "Plástico",
        "$2.00",
        "January 4, 2026",
        "January 4, 2026 9:00 AM",
      ],
    ],
    income: [
      [
        "Quincena",
        "Sueldo",
        "Banco Uno",
        "$600.00",
        "January 15, 2026",
        "January 15, 2026 9:00 AM",
      ],
      [
        "Cuadrar",
        "Ajuste (ingreso)",
        "Cartera",
        "$3.00",
        "January 16, 2026",
        "January 16, 2026 9:00 AM",
      ],
    ],
    transfer: [
      ["Retiro", "Banco Uno", "Cartera", "$150.00", "January 17, 2026", "January 17, 2026 9:00 AM"],
    ],
  },
});

export function source(
  rows = baseRows(),
  config = baseConfig(),
  templates?: TemplateEntry[],
): ImportSource {
  return {
    config: JSON.stringify(config),
    templates: templates && JSON.stringify(templates),
    years: Object.entries(rows).map(([year, files]) => ({
      year,
      files: {
        expense: csv(EXPENSES, files.expense),
        income: csv(INCOMES, files.income),
        transfer: csv(TRANSFERS, files.transfer),
      },
    })),
  };
}

/** Un orden cualquiera pero fijo, para comparar listas cuyo orden no importa. */
export const byText = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : 1);
