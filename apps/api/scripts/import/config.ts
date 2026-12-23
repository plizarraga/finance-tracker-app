import {
  CATEGORY_KINDS,
  centsSchema,
  creditLimitSchema,
  createAccountSchema,
  createCategorySchema,
  localDateSchema,
  MOVEMENT_TYPES,
  normalizeText,
  TEMPLATE_TYPES,
} from "contract";
import { z } from "zod";

const names = z.array(z.string().trim().min(1));

const accountSchema = createAccountSchema.omit({ id: true }).extend({
  earnsYield: createAccountSchema.shape.earnsYield.unwrap(),
  sortOrder: createAccountSchema.shape.sortOrder.unwrap(),
  /** Desde qué fecha vale cada límite de una cuenta de crédito. */
  limits: z.array(creditLimitSchema).default([]),
  archived: z.boolean(),
  from: names,
});

const categorySchema = createCategorySchema.omit({ id: true }).extend({
  essential: createCategorySchema.shape.essential.unwrap(),
  archived: z.boolean(),
  from: names,
});

/** Las cuentas y la categoría van por su nombre final. Lo demás lo revisa el esquema de `contract`. */
const references = {
  account: z.string().trim(),
  toAccount: z.string().trim().nullish(),
  category: z.string().trim().nullish(),
};

const extraSchema = z.strictObject({
  type: z.enum(MOVEMENT_TYPES),
  date: localDateSchema,
  cents: centsSchema,
  name: z.string(),
  note: z.string(),
  ...references,
});

const totalSchema = z.strictObject({ count: z.int().min(0), cents: z.int().min(0) });

const isTimeZone = (timeZone: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat("en-US", { timeZone }));
  } catch {
    return false;
  }
};

const configSchema = z.strictObject({
  timeZone: z.string().refine(isTimeZone, "no es una zona horaria"),
  accounts: z.array(accountSchema),
  categories: z.array(categorySchema),
  adjustmentCategories: z.strictObject({ expense: names, income: names }),
  extra: z.array(extraSchema),
  expected: z.strictObject({
    totals: z.record(
      z.string().regex(/^\d{4}$/),
      z.strictObject({ expense: totalSchema, income: totalSchema, transfer: totalSchema }),
    ),
    balances: z.record(z.string(), centsSchema),
  }),
});
export type ImportConfig = z.infer<typeof configSchema>;
/** `config.json` como se escribe, con lo opcional sin llenar. */
export type ImportConfigInput = z.input<typeof configSchema>;

const templatesSchema = z.array(
  z.strictObject({
    key: z.string().trim().min(1),
    type: z.enum(TEMPLATE_TYPES),
    name: z.string(),
    cents: z.int().nullable(),
    note: z.string(),
    pinned: z.boolean(),
    repeatMonths: z.int().nullable(),
    nextDate: z.string().nullable(),
    ...references,
  }),
);
export type TemplateEntry = z.infer<typeof templatesSchema>[number];

const { localeError } = z.locales.es();

/** Lo que un esquema no acepta, cada cosa con el campo donde está. */
export function check<T>(
  schema: z.ZodType<T>,
  value: unknown,
): { data: T; problems: [] } | { data?: undefined; problems: string[] } {
  const result = schema.safeParse(value, { error: localeError });
  if (result.success) return { data: result.data, problems: [] };
  return {
    problems: result.error.issues.map(({ path, message }) =>
      path.length > 0 ? `${path.join(".")}: ${message}` : message,
    ),
  };
}

function readJson<T>(file: string, text: string, schema: z.ZodType<T>, errors: string[]) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    errors.push(`${file}: no es JSON válido (${String(error)})`);
    return undefined;
  }
  const { data, problems } = check(schema, value);
  errors.push(...problems.map((problem) => `${file}: ${problem}`));
  return data;
}

function repeated(values: string[]): string[] {
  return [...new Set(values.filter((value, i) => values.indexOf(value) !== i))];
}

/** La base no distingue mayúsculas ni acentos en los nombres de cuentas y categorías. */
function repeatedNames(names: string[]): string[] {
  const normalized = names.map(normalizeText);
  return [...new Set(names.filter((_, i) => normalized.indexOf(normalized[i] ?? "") !== i))];
}

export function readConfig(text: string, errors: string[]): ImportConfig | undefined {
  const config = readJson("config.json", text, configSchema, errors);
  if (!config) return undefined;
  const { accounts, categories, adjustmentCategories, expected } = config;
  const fail = (problem: string) => errors.push(`config.json: ${problem}`);

  const accountNames = accounts.map(({ name }) => name);
  for (const name of repeatedNames(accountNames)) fail(`hay dos cuentas «${name}»`);
  for (const name of repeated(accounts.flatMap(({ from }) => from))) {
    fail(`la cuenta «${name}» de los CSV está en dos lugares`);
  }
  for (const { name, kind, statementDay, limits } of accounts) {
    if (kind !== "credit" && (statementDay || limits.length > 0)) {
      fail(`la cuenta «${name}» no es de crédito: no lleva statementDay ni limits`);
    }
    for (const date of repeated(limits.map(({ fromDate }) => fromDate))) {
      fail(`la cuenta «${name}» tiene dos límites del ${date}`);
    }
  }
  for (const name of Object.keys(expected.balances)) {
    if (!accountNames.includes(name)) fail(`se espera un saldo de «${name}», que no es una cuenta`);
  }
  for (const kind of CATEGORY_KINDS) {
    const own = categories.filter((category) => category.kind === kind);
    for (const name of repeatedNames(own.map((category) => category.name))) {
      fail(`hay dos categorías «${name}» de tipo ${kind}`);
    }
    const from = [...own.flatMap((category) => category.from), ...adjustmentCategories[kind]];
    for (const name of repeated(from)) {
      fail(`la categoría «${name}» (${kind}) de los CSV está en dos lugares`);
    }
  }
  return config;
}

export function readTemplates(text: string | undefined, errors: string[]): TemplateEntry[] {
  if (text === undefined) return [];
  const templates = readJson("plantillas.json", text, templatesSchema, errors) ?? [];
  for (const key of repeated(templates.map((template) => template.key))) {
    errors.push(`plantillas.json: hay dos plantillas con la clave «${key}»`);
  }
  return templates;
}
