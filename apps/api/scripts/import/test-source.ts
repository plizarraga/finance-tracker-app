import type { ImportConfigInput, TemplateEntry } from "./config.ts";
import { buildAccountEntry, buildCategoryEntry } from "./import-config.factory.ts";
import type { CsvType, ImportSource } from "./plan.ts";

/** Una exportación inventada: cada prueba cambia solo lo que le interesa. */

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
export const csv = (header: string, rows: string[][]) =>
  `\uFEFF${[header, ...rows.map((row) => row.map(cell).join(","))].join("\r\n")}\r\n`;

export const EXPENSES = "Name,Category,Account,Amount,Date,Created time";
export const INCOMES = "Name,Source,Account,Amount,Date,Created time";
export const TRANSFERS = "Name,Transfer From,Transfer To,Amount,Date,Created time";

const count = (n: number, cents: number) => ({ count: n, cents });

export const baseConfig = (): ImportConfigInput => ({
  timeZone: "America/Tijuana",
  accounts: [
    buildAccountEntry({ name: "Nómina", openingCents: 100_000, from: ["Banco Uno"] }),
    buildAccountEntry({
      name: "Cartera",
      kind: "cash",
      openingCents: 20_000,
      sortOrder: 1,
      from: ["Cartera"],
    }),
    buildAccountEntry({
      name: "Plástico",
      kind: "credit",
      openingCents: -5_000,
      sortOrder: 2,
      from: ["Plástico"],
    }),
  ],
  categories: [
    buildCategoryEntry({ name: "Comer fuera", from: ["Fonda, Antojo", "Fonda"] }),
    buildCategoryEntry({ name: "Casa", essential: true, from: ["Casa"] }),
    buildCategoryEntry({ name: "Sueldo", kind: "income", from: ["Sueldo"] }),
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

/** La configuración de siempre, con día de corte y un límite en la tarjeta. Lo que la prueba compara, lo pasa ella. */
export function cardConfig(change: Partial<ImportConfigInput["accounts"][number]> = {}) {
  const config = baseConfig();
  const limits = [{ fromDate: "2026-01-01", cents: 90_000 }];
  Object.assign(config.accounts[2] ?? {}, { statementDay: 15, limits, ...change });
  return config;
}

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

/** Un gasto del CSV de 2026. */
export const expenseRow = (
  name: string,
  amount: string,
  change: Partial<Record<"category" | "account" | "date" | "created", string>> = {},
) => [
  name,
  change.category ?? "Casa",
  change.account ?? "Banco Uno",
  amount,
  change.date ?? "January 5, 2026",
  change.created ?? "January 5, 2026 9:00 AM",
];

/** La exportación de siempre, con estos gastos en 2026 en lugar de los suyos. */
export const withExpenses = (...expense: string[][]) => {
  const rows = baseRows();
  rows["2026"] = { expense, income: [], transfer: [] };
  return source(rows);
};

/** La exportación de siempre, con el texto de un archivo cambiado. Sin texto, el archivo falta. */
export function withFile(
  year: string,
  type: CsvType,
  change: (text: string) => string | undefined,
): ImportSource {
  const input = source();
  const files = input.years.find((y) => y.year === year)?.files;
  if (!files?.[type]) throw new Error(`La exportación de prueba no tiene ${type} de ${year}`);
  files[type] = change(files[type]);
  return input;
}

/** Un orden cualquiera pero fijo, para comparar listas cuyo orden no importa. */
export const byText = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : 1);
