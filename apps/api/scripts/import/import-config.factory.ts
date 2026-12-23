import type { ImportConfigInput, TemplateEntry } from "./config.ts";

type AccountEntry = ImportConfigInput["accounts"][number];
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
