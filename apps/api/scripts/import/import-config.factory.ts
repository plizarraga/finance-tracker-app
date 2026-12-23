import type { ImportConfigInput, TemplateEntry } from "./config.ts";

type AccountEntry = ImportConfigInput["accounts"][number];
type ExtraEntry = ImportConfigInput["extra"][number];
type CategoryEntry = ImportConfigInput["categories"][number];

/** Una cuenta de `config.json`. Como en el archivo, `limits` se puede omitir. */
export const buildAccountEntry = (
  change: Pick<AccountEntry, "name"> & Partial<AccountEntry>,
): AccountEntry => ({
  kind: "checking",
  openingCents: 0,
  openingDate: "2026-01-01",
  earnsYield: false,
  sortOrder: 0,
  archived: false,
  from: [],
  ...change,
});

/** Una categoría de `config.json`. */
export const buildCategoryEntry = (
  change: Pick<CategoryEntry, "name"> & Partial<CategoryEntry>,
): CategoryEntry => ({
  kind: "expense",
  essential: false,
  archived: false,
  from: [],
  ...change,
});

/** Un movimiento de `extra`, en una cuenta de `baseConfig`. Un gasto o un ingreso necesita además su `category`. */
export const buildExtraEntry = (change: Partial<ExtraEntry> = {}): ExtraEntry => ({
  type: "adjustment",
  date: "2026-01-01",
  cents: 1,
  account: "Nómina",
  name: "",
  note: "",
  ...change,
});

/** Una plantilla de `plantillas.json`, con la cuenta y la categoría de `baseConfig`. */
export const buildTemplateEntry = (change: Partial<TemplateEntry> = {}): TemplateEntry => ({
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
