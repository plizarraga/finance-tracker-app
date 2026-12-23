import {
  type Category,
  createTemplateSchema,
  importedMovementSchema,
  type MovementType,
  normalizeText,
  type Template,
  TEMPLATE_TYPES,
  type TemplateType,
} from "contract";
import { check, type ImportConfig, readConfig, readTemplates } from "./config.ts";
import { type Csv, parseCsv } from "./csv.ts";
import { digest, stableId, timedId } from "./ids.ts";
import { parseAmount, parseCreatedAt, parseDay, parseRelation, zonedInstant } from "./notion.ts";
import type { ImportData, ImportMovement } from "./write.ts";

type CategoryKind = Category["kind"];

/** Los tipos que exporta Notion: los mismos que puede tener una plantilla. */
export const CSV_TYPES = TEMPLATE_TYPES;
export type CsvType = TemplateType;

const FILES: Record<CsvType, { file: string; account: string; to?: string; category?: string }> = {
  expense: { file: "expenses", account: "Account", category: "Category" },
  income: { file: "incomes", account: "Account", category: "Source" },
  transfer: { file: "transfers", account: "Transfer From", to: "Transfer To" },
};

export type ImportSource = {
  config: string;
  templates?: string;
  years: { year: string; files: Partial<Record<CsvType, string>> }[];
};

export const csvFile = (year: string, type: CsvType) => `${year}/${FILES[type].file}${year}.csv`;

export type Total = { count: number; cents: number };
type ByYear<Key extends string> = Record<string, Record<Key, Total>>;

/** Un movimiento, como lo lee una persona en el reporte. */
export type Line = {
  where: string;
  type: MovementType;
  date: string;
  cents: number;
  accounts: string;
  name: string;
};

export type CategoryLine = {
  kind: CategoryKind;
  /** `null` si sus filas entran como ajuste. */
  final: string | null;
  original: string;
  years: Record<string, Total>;
};

export type Plan = {
  data: ImportData;
  years: string[];
  /** Lo que dicen los CSV, sumado en milésimos antes de repartir los medios centavos. */
  csv: ByYear<CsvType>;
  /** Las filas de los CSV que entran como ajuste. */
  adjusted: ByYear<CategoryKind>;
  /** Los movimientos de `config.extra`. */
  extras: ByYear<MovementType>;
  expected: ImportConfig["expected"];
  categories: CategoryLine[];
  review: {
    adjustments: Line[];
    halfCents: (Line & { mills: number })[];
    zeros: Line[];
    omitted: Line[];
    duplicates: Line[][];
    droppedColumns: { file: string; column: string; rows: number }[];
    unusedAccounts: string[];
    unusedCategories: string[];
    unmatchedTemplates: string[];
  };
};

type Row = {
  where: string;
  year: string;
  type: CsvType;
  name: string;
  note: string;
  date: string;
  createdAt: number;
  mills: number;
  account: string;
  toAccount: string | null;
  category: string | null;
  /** Lo que identifica la fila en cualquier exportación: sin URL ni posición. */
  key: unknown[];
};

const totals = <Key extends string>(keys: readonly Key[]) =>
  Object.fromEntries(keys.map((key) => [key, { count: 0, cents: 0 }])) as Record<Key, Total>;

const add = (total: Total, cents: number) => {
  total.count++;
  total.cents += cents;
};

const groupBy = <T>(items: T[], keyOf: (item: T) => string): T[][] => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
};

/**
 * Convierte la exportación en lo que se va a guardar. No toca ninguna base. Si algo no se entiende no hay
 * plan, y `errors` trae todo lo que se encontró.
 */
export function buildPlan(source: ImportSource): { plan?: Plan; errors: string[] } {
  const errors: string[] = [];
  const config = readConfig(source.config, errors);
  const templates = readTemplates(source.templates, errors);
  if (!config) return { errors };
  if (source.years.length === 0) errors.push("No hay ninguna carpeta de año, como `2025`.");

  const droppedColumns: Plan["review"]["droppedColumns"] = [];
  const rows: Row[] = [];
  for (const { year, files } of source.years) {
    for (const type of CSV_TYPES) {
      const file = csvFile(year, type);
      const text = files[type];
      if (text === undefined) {
        errors.push(`${file}: falta el archivo`);
        continue;
      }
      const csv = parseCsv(text);
      errors.push(...csv.problems.map((problem) => `${file}, ${problem}`));
      droppedColumns.push(...findDroppedColumns(file, type, csv));
      rows.push(...readRows(file, year, type, csv, config.timeZone, errors));
    }
  }
  // El orden de las filas cambia entre exportaciones; el medio centavo no debe cambiar de fila.
  const sortKey = new Map(rows.map((row) => [row, digest(row.key)]));
  rows.sort(
    (a, b) =>
      a.createdAt - b.createdAt ||
      ((sortKey.get(a) ?? "") < (sortKey.get(b) ?? "")
        ? -1
        : Number(sortKey.get(a) !== sortKey.get(b))),
  );

  const { accounts, categories } = resolveNames(config, rows, errors);
  const cents = splitHalfCents(rows, errors);

  const years = [
    ...new Set([
      ...source.years.map(({ year }) => year),
      ...config.extra.map((e) => e.date.slice(0, 4)),
    ]),
  ].toSorted();
  const byYear = <Key extends string>(keys: readonly Key[]): ByYear<Key> =>
    Object.fromEntries(years.map((year) => [year, totals(keys)]));
  const csv = byYear(CSV_TYPES);
  const adjusted = byYear(["expense", "income"] as const);
  const extras = byYear(["expense", "income", "transfer", "adjustment"] as const);
  const categoryLines = new Map<string, CategoryLine>();
  const lines = new Map<ImportMovement, Line>();
  const halfCents: Plan["review"]["halfCents"] = [];
  const omitted: Line[] = [];
  const seen = new Map<string, number>();

  /** Valida un movimiento y le pone sus ids. Una fila en $0.00 se acepta: la base la admite. */
  const toMovement = (
    where: string,
    input: Omit<ImportMovement, "id" | "importRef">,
    key: unknown[],
    { allowZero }: { allowZero: boolean },
  ): ImportMovement | undefined => {
    const { type, date, cents: amount, accountId, toAccountId, categoryId, name, note } = input;
    const { data, problems } = check(importedMovementSchema, {
      type,
      date,
      cents: allowZero && amount === 0 ? 1 : amount,
      accountId,
      ...(toAccountId && { toAccountId }),
      ...(categoryId && { categoryId }),
      name,
      note,
    });
    errors.push(...problems.map((problem) => `${where}: ${problem}`));
    if (accountId === toAccountId) errors.push(`${where}: sale y entra en la misma cuenta`);
    if (!data) return undefined;
    const content = JSON.stringify(key);
    const occurrence = (seen.get(content) ?? 0) + 1;
    seen.set(content, occurrence);
    const importRef = digest([...key, occurrence]);
    const id = timedId(input.createdAt, importRef);
    return { ...input, id, importRef, name: data.name, note: data.note };
  };

  const accountName = new Map(config.accounts.map(({ name }) => [accountIdOf(name), name]));
  const lineOf = (
    where: string,
    {
      type,
      date,
      cents: amount,
      accountId,
      toAccountId,
      name,
    }: Omit<ImportMovement, "id" | "importRef">,
  ): Line => ({
    where,
    type,
    date,
    cents: amount,
    accounts: [accountId, ...(toAccountId ? [toAccountId] : [])]
      .map((id) => accountName.get(id) ?? "?")
      .join(" → "),
    name,
  });

  const movements: ImportMovement[] = [];
  for (const [i, row] of rows.entries()) {
    const amount = cents[i] ?? 0;
    const accountId = accounts.get(row.account);
    const toAccountId = row.toAccount === null ? null : accounts.get(row.toAccount);
    const category =
      row.category === null ? null : categories.get(categoryKey(row.type, row.category));
    // Un nombre sin asignar ya está entre los errores.
    if (!accountId || toAccountId === undefined || category === undefined) continue;

    const csvTotal = csv[row.year]?.[row.type];
    if (csvTotal) add(csvTotal, row.mills);
    if (category && row.type !== "transfer" && row.category !== null) {
      const key = categoryKey(row.type, row.category);
      const line = categoryLines.get(key) ?? {
        kind: row.type,
        final: category.final,
        original: row.category,
        years: {},
      };
      categoryLines.set(key, line);
      add((line.years[row.year] ??= { count: 0, cents: 0 }), amount);
    }
    const isAdjustment = category !== null && category.final === null;
    if (isAdjustment && row.type !== "transfer") {
      const total = adjusted[row.year]?.[row.type];
      if (total) add(total, amount);
    }
    const input = {
      type: isAdjustment ? ("adjustment" as const) : row.type,
      date: row.date,
      cents: isAdjustment && row.type === "expense" && amount !== 0 ? -amount : amount,
      accountId,
      toAccountId,
      categoryId: category?.id ?? null,
      name: row.name,
      note: row.note,
      createdAt: row.createdAt,
    };
    const line = lineOf(row.where, input);
    if (row.mills % 10 !== 0) halfCents.push({ ...line, mills: row.mills });
    if (isAdjustment && amount === 0) {
      omitted.push(line);
      continue;
    }
    const movement = toMovement(row.where, input, row.key, { allowZero: true });
    if (!movement) continue;
    movements.push(movement);
    lines.set(movement, line);
  }

  for (const [i, extra] of config.extra.entries()) {
    const where = `config.json, extra.${i}`;
    const references = resolveFinal(config, where, extra, errors);
    // Notion no lo registró: se le pone el mediodía de su fecha.
    const createdAt = zonedInstant(extra.date, 12, 0, config.timeZone);
    if (!references || createdAt === null) continue;
    const { type, date, cents: amount, name, note } = extra;
    const input = { type, date, cents: amount, ...references, name, note, createdAt };
    const { accountId, toAccountId, categoryId } = references;
    const key = [type, createdAt, date, name.trim(), accountId, toAccountId, categoryId, amount];
    const movement = toMovement(where, input, key, { allowZero: false });
    if (!movement) continue;
    movements.push(movement);
    lines.set(movement, lineOf(where, input));
    const total = extras[date.slice(0, 4)]?.[type];
    if (total) add(total, amount);
  }

  const planned = templates.flatMap((entry, i): Template[] => {
    const where = `plantillas.json, ${i}`;
    const references = resolveFinal(config, where, entry, errors);
    if (!references) return [];
    const { accountId, toAccountId, categoryId } = references;
    const { type, name, cents: amount, note, pinned, repeatMonths, nextDate } = entry;
    const { data, problems } = check(createTemplateSchema, {
      id: stableId("template", entry.key),
      type,
      name,
      cents: amount,
      accountId,
      ...(toAccountId && { toAccountId }),
      ...(categoryId && { categoryId }),
      note,
      pinned,
      repeatMonths,
      nextDate,
    });
    errors.push(...problems.map((problem) => `${where}: ${problem}`));
    if ((repeatMonths === null) !== (nextDate === null)) {
      errors.push(`${where}: repeatMonths y nextDate van juntos`);
    }
    if (accountId === toAccountId) errors.push(`${where}: sale y entra en la misma cuenta`);
    if (!data) return [];
    const uses = movements
      .filter((m) => m.type === type && normalizeText(m.name) === normalizeText(data.name))
      .map((m) => m.createdAt);
    return [
      {
        id: stableId("template", entry.key),
        type,
        name: data.name,
        cents: amount,
        accountId,
        toAccountId,
        categoryId,
        note: data.note,
        pinned,
        lastUsedAt: uses.length > 0 ? Math.max(...uses) : null,
        repeatMonths,
        anchorDay: nextDate === null ? null : Number(nextDate.slice(8)),
        nextDate,
      },
    ];
  });

  if (errors.length > 0) return { errors };

  for (const year of Object.values(csv)) {
    // Exacto: los medios centavos van por parejas dentro de cada archivo.
    for (const total of Object.values(year)) total.cents /= 10;
  }
  const listOf = (matches: (m: ImportMovement) => boolean) =>
    movements.filter(matches).flatMap((m) => lines.get(m) ?? []);
  const used = new Set(movements.flatMap((m) => [m.accountId, m.toAccountId, m.categoryId]));
  const plannedCategories = config.categories.map(({ from: _from, ...category }) => ({
    id: categoryIdOf(category.kind, category.name),
    ...category,
  }));

  return {
    errors,
    plan: {
      data: {
        accounts: config.accounts.map(({ from: _from, limits: _limits, ...account }) => ({
          id: accountIdOf(account.name),
          ...account,
        })),
        limits: config.accounts.flatMap(({ name, limits }) =>
          limits.map((limit) => ({ accountId: accountIdOf(name), ...limit })),
        ),
        categories: plannedCategories,
        templates: planned,
        movements,
      },
      years,
      csv,
      adjusted,
      extras,
      expected: config.expected,
      categories: [...categoryLines.values()],
      review: {
        adjustments: listOf((m) => m.type === "adjustment"),
        halfCents,
        zeros: listOf((m) => m.cents === 0),
        omitted,
        duplicates: groupBy(movements, (m) =>
          JSON.stringify([
            m.type,
            m.date,
            m.accountId,
            m.toAccountId,
            m.cents,
            normalizeText(m.name),
          ]),
        )
          .filter((group) => group.length > 1)
          .map((group) => group.flatMap((m) => lines.get(m) ?? [])),
        droppedColumns,
        unusedAccounts: config.accounts
          .map(({ name }) => name)
          .filter((name) => !used.has(accountIdOf(name))),
        unusedCategories: plannedCategories
          .filter(({ id }) => !used.has(id))
          .map(({ name }) => name),
        unmatchedTemplates: planned.filter((t) => t.lastUsedAt === null).map((t) => t.name),
      },
    },
  };
}

const accountIdOf = (name: string) => stableId("account", name);
const categoryIdOf = (kind: CategoryKind, name: string) => stableId("category", kind, name);
const categoryKey = (type: CsvType, original: string) => `${type} ${original}`;

function neededColumns(type: CsvType): string[] {
  const { account, to, category } = FILES[type];
  return [
    "Name",
    ...(category ? [category] : []),
    account,
    ...(to ? [to] : []),
    "Amount",
    "Date",
    "Created time",
  ];
}

function findDroppedColumns(file: string, type: CsvType, { header, rows }: Csv) {
  const kept = [...neededColumns(type), "Notes"];
  return header
    .map((column, i) => ({ file, column, rows: rows.filter((row) => row[i]?.trim()).length }))
    .filter((dropped) => dropped.rows > 0 && !kept.includes(dropped.column));
}

function readRows(
  file: string,
  year: string,
  type: CsvType,
  { header, rows }: Csv,
  timeZone: string,
  errors: string[],
): Row[] {
  const missing = neededColumns(type).filter(
    (column) => header.filter((name) => name === column).length !== 1,
  );
  if (missing.length > 0) {
    errors.push(
      ...missing.map((column) => `${file}: falta la columna «${column}» o está repetida`),
    );
    return [];
  }
  const { account, to, category } = FILES[type];
  return rows.flatMap((values, i) => {
    // La fila 1 es el encabezado, como la numera una hoja de cálculo.
    const where = `${file}, fila ${i + 2}`;
    const before = errors.length;
    const fail = (problem: string) => void errors.push(`${where}: ${problem}`);
    if (values.length !== header.length) {
      fail(`trae ${values.length} columnas y el encabezado ${header.length}`);
      return [];
    }
    const text = (column: string) => values[header.indexOf(column)]?.trim() ?? "";
    const read = <T>(column: string, parse: (value: string) => T | null): T | null => {
      const value = parse(text(column));
      if (!text(column)) fail(`${column} está vacía`);
      else if (value === null) fail(`${column}: no se entiende «${text(column)}»`);
      return value;
    };
    const relation = (column: string | undefined) => {
      if (!column) return null;
      const name = parseRelation(text(column));
      if (name === null) fail(`${column}: trae más de una relación`);
      if (name === "") fail(`${column} está vacía`);
      return name;
    };
    const row = {
      where,
      year,
      type,
      name: text("Name"),
      note: text("Notes"),
      date: read("Date", parseDay) ?? "",
      createdAt: read("Created time", (value) => parseCreatedAt(value, timeZone)) ?? 0,
      mills: read("Amount", parseAmount) ?? 0,
      account: relation(account) ?? "",
      toAccount: relation(to),
      category: relation(category),
    };
    if (row.date && !row.date.startsWith(year)) fail(`su fecha, ${row.date}, no es de ${year}`);
    if (errors.length > before) return [];
    const { name, date, createdAt, mills, toAccount } = row;
    const key = [type, createdAt, date, name, row.account, toAccount, row.category, mills];
    return [{ ...row, key }];
  });
}

/** Del nombre en los CSV a lo que se guarda. Lo que no esté en la configuración es un error. */
function resolveNames(config: ImportConfig, rows: Row[], errors: string[]) {
  const accounts = new Map(
    config.accounts.flatMap(({ name, from }) =>
      from.map((original) => [original, accountIdOf(name)] as const),
    ),
  );
  const categories = new Map<string, { id: string | null; final: string | null }>();
  for (const { kind, name, from } of config.categories) {
    for (const original of from) {
      categories.set(categoryKey(kind, original), { id: categoryIdOf(kind, name), final: name });
    }
  }
  for (const kind of ["expense", "income"] as const) {
    for (const original of config.adjustmentCategories[kind]) {
      categories.set(categoryKey(kind, original), { id: null, final: null });
    }
  }

  const report = (what: string, names: string[]) => {
    const groups = groupBy(names, (name) => name).toSorted((a, b) => b.length - a.length);
    if (groups.length === 0) return;
    const list = groups.map((group) => `«${group[0]}» (${group.length})`).join(", ");
    errors.push(`config.json: ${what} de los CSV sin asignar en ningún \`from\`: ${list}`);
  };
  const usedAccounts = rows.flatMap((row) => [
    row.account,
    ...(row.toAccount ? [row.toAccount] : []),
  ]);
  report(
    "cuentas",
    usedAccounts.filter((name) => !accounts.has(name)),
  );
  for (const [kind, what] of [
    ["expense", "categorías de gasto"],
    ["income", "categorías de ingreso"],
  ] as const) {
    const used = rows.flatMap((row) => (row.type === kind && row.category ? [row.category] : []));
    report(
      what,
      used.filter((name) => !categories.has(categoryKey(kind, name))),
    );
  }
  return { accounts, categories };
}

/** Las cuentas y la categoría de un extra o una plantilla, que ya van con su nombre final. */
function resolveFinal(
  config: ImportConfig,
  where: string,
  entry: {
    type: MovementType;
    account: string;
    toAccount?: string | null;
    category?: string | null;
  },
  errors: string[],
) {
  const { type, account, toAccount, category } = entry;
  const before = errors.length;
  for (const name of [account, ...(toAccount ? [toAccount] : [])]) {
    if (!config.accounts.some((a) => a.name === name))
      errors.push(`${where}: no existe la cuenta «${name}»`);
  }
  const kind = type === "income" ? "income" : "expense";
  if (category && !config.categories.some((c) => c.kind === type && c.name === category)) {
    errors.push(`${where}: no existe la categoría «${category}» para ${type}`);
  }
  if (errors.length > before) return undefined;
  return {
    accountId: accountIdOf(account),
    toAccountId: toAccount ? accountIdOf(toAccount) : null,
    categoryId: category ? categoryIdOf(kind, category) : null,
  };
}

/**
 * Los centavos de cada fila. Los medios centavos van por parejas de la misma cuenta y el mismo monto: uno
 * baja y el siguiente sube, y así la suma no cambia.
 */
function splitHalfCents(rows: Row[], errors: string[]): number[] {
  const halves = rows.filter((row) => row.mills % 10 !== 0);
  const roundedUp = new Set<Row>();
  for (const group of groupBy(halves, ({ year, type, account, toAccount, mills }) =>
    JSON.stringify([year, type, account, toAccount, mills]),
  )) {
    for (const [i, row] of group.entries()) if (i % 2 === 1) roundedUp.add(row);
    const last = group.at(-1);
    if (last && group.length % 2 === 1) {
      errors.push(
        `${last.where}: el medio centavo no tiene pareja en la misma cuenta y con el mismo monto`,
      );
    }
  }
  return rows.map((row) => Math.floor(row.mills / 10) + Number(roundedUp.has(row)));
}
