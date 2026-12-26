import { formatCents, type MovementType } from "contract";
import { type Measurement, TYPE_NAMES } from "./measure.ts";
import {
  CSV_TYPES,
  type CategoryLine,
  type CsvType,
  type Line,
  type Plan,
  type Total,
} from "./plan.ts";
import { reviewTemplateDates } from "./template-dates.ts";

export const money = (cents: number) => `${cents < 0 ? "-" : ""}$${formatCents(Math.abs(cents))}`;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const same = (a: Total | undefined, b: Total | undefined) =>
  a?.count === b?.count && a?.cents === b?.cents;
const show = ({ count, cents }: Total) => `${count} por ${money(cents)}`;
const NONE: Total = { count: 0, cents: 0 };

/**
 * Lo que debe haber en la base según los CSV: lo que no salió como ajuste, más los extras. Los ajustes
 * llevan su signo, y los de $0.00 no entran.
 */
function expectedInDatabase(plan: Plan, year: string, type: MovementType): Total {
  const extra = plan.extras[year]?.[type] ?? NONE;
  const adjusted = plan.adjusted[year] ?? { expense: NONE, income: NONE };
  if (type === "adjustment") {
    const omitted = plan.review.omitted.filter(({ date }) => date.startsWith(year)).length;
    return {
      count: adjusted.expense.count + adjusted.income.count - omitted + extra.count,
      cents: adjusted.income.cents - adjusted.expense.cents + extra.cents,
    };
  }
  const total = plan.csv[year]?.[type] ?? NONE;
  const out = type === "transfer" ? NONE : adjusted[type];
  return {
    count: total.count - out.count + extra.count,
    cents: total.cents - out.cents + extra.cents,
  };
}

/** Los errores impiden importar; los avisos los decide la persona. */
export function reviewPlan(
  plan: Plan,
  measured: Measurement,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const expectedYears = Object.keys(plan.expected.totals);
  for (const year of [...new Set([...plan.years, ...expectedYears])].toSorted()) {
    const expected = plan.expected.totals[year];
    const hasRows = CSV_TYPES.some((type) => plan.csv[year]?.[type].count);
    if (!expected && hasRows)
      errors.push(`${year}: la configuración no dice sus totales esperados.`);
    for (const type of CSV_TYPES) {
      const total = plan.csv[year]?.[type] ?? NONE;
      if (expected && !same(total, expected[type])) {
        errors.push(
          `${year}, ${TYPE_NAMES[type]}: los CSV traen ${show(total)} y se esperaban ${show(expected[type])}.`,
        );
      }
    }
    if (!plan.years.includes(year)) continue;
    for (const type of [...CSV_TYPES, "adjustment"] as const) {
      const planned = expectedInDatabase(plan, year, type);
      const actual = measured.totals[year]?.[type] ?? NONE;
      if (!same(planned, actual)) {
        errors.push(
          `${year}, ${TYPE_NAMES[type]}: en la base quedaron ${show(actual)} y debían ser ${show(planned)}.`,
        );
      }
    }
  }
  for (const { name, cents } of measured.accounts) {
    const expected = plan.expected.balances[name];
    if (expected === undefined) {
      warnings.push(
        `${name}: la configuración no dice su saldo esperado; quedó en ${money(cents)}.`,
      );
    } else if (expected !== cents) {
      warnings.push(
        `${name}: quedó en ${money(cents)} y se esperaba ${money(expected)}; diferencia de ${money(cents - expected)}.`,
      );
    }
  }
  warnings.push(...reviewTemplateDates(plan.data));
  return { errors, warnings };
}

const cell = (value: string | number) =>
  String(value).replaceAll("\\", "\\\\").replaceAll("|", "\\|").replace(/\s+/g, " ");

function table(header: string[], rows: (string | number)[][], numbersFrom: number): string {
  if (rows.length === 0) return "Nada.";
  const line = (cells: (string | number)[]) => `| ${cells.map(cell).join(" | ")} |`;
  const rule = header.map((_, i) => (i < numbersFrom ? "---" : "---:"));
  return [line(header), line(rule), ...rows.map(line)].join("\n");
}

const list = (items: string[]) =>
  items.length > 0 ? items.map((item) => `- ${cell(item)}`).join("\n") : "Nada.";

const lines = (rows: Line[]) =>
  table(
    ["Fecha", "Tipo", "Nombre", "Cuentas", "Dónde", "Monto"],
    rows.map(({ date, type, name, accounts, where, cents }) => [
      date,
      TYPE_NAMES[type],
      name,
      accounts,
      where,
      money(cents),
    ]),
    5,
  );

function totalsTable(plan: Plan, measured: Measurement): string {
  const rows = plan.years.flatMap((year) =>
    CSV_TYPES.map((type: CsvType) => {
      const total = plan.csv[year]?.[type] ?? NONE;
      const expected = plan.expected.totals[year]?.[type];
      const actual = measured.totals[year]?.[type] ?? NONE;
      const extra = plan.extras[year]?.[type] ?? NONE;
      const out = type === "transfer" ? NONE : (plan.adjusted[year]?.[type] ?? NONE);
      const fits =
        same(total, expected ?? (total.count === 0 ? NONE : undefined)) &&
        same(actual, expectedInDatabase(plan, year, type));
      return [
        year,
        capitalize(TYPE_NAMES[type]),
        total.count,
        money(total.cents),
        expected?.count ?? "—",
        expected ? money(expected.cents) : "—",
        actual.count - extra.count,
        money(actual.cents - extra.cents),
        out.count,
        money(out.cents),
        extra.count > 0 ? show(extra) : "—",
        fits ? "Sí" : "**No**",
      ];
    }),
  );
  return table(
    [
      "Año",
      "Tipo",
      "Filas del CSV",
      "Suma del CSV",
      "Filas esperadas",
      "Suma esperada",
      "En la base",
      "Suma en la base",
      "Como ajuste",
      "Suma como ajuste",
      "Extras",
      "Cuadra",
    ],
    rows,
    2,
  );
}

function adjustmentsTable(plan: Plan, measured: Measurement): string {
  return table(
    ["Año", "Ajustes en la base", "Neto en la base", "Neto que debía ser"],
    plan.years.map((year) => {
      const actual = measured.totals[year]?.adjustment ?? NONE;
      return [
        year,
        actual.count,
        money(actual.cents),
        money(expectedInDatabase(plan, year, "adjustment").cents),
      ];
    }),
    1,
  );
}

function categoriesTable(plan: Plan, kind: "expense" | "income"): string {
  const own = plan.categories.filter((line) => line.kind === kind);
  const sum = (rows: CategoryLine[], year?: string) =>
    rows
      .flatMap((row) => (year ? (row.years[year] ?? []) : Object.values(row.years)))
      .reduce((a, b) => ({ count: a.count + b.count, cents: a.cents + b.cents }), NONE);
  const cells = (rows: CategoryLine[]) =>
    [...plan.years, undefined].map((year) => {
      const { count, cents } = sum(rows, year);
      return count > 0 ? `${count} · ${money(cents)}` : "—";
    });
  const groups = [...new Set(own.map(({ final }) => final))]
    .map((final) => ({ final, rows: own.filter((line) => line.final === final) }))
    .toSorted((a, b) => sum(b.rows).cents - sum(a.rows).cents);
  return table(
    ["Final", "← Originales", ...plan.years, "Total"],
    groups.flatMap(({ final, rows }) => {
      const title = final === null ? "*Ajuste, sin categoría*" : `**${final}**`;
      const only = rows.length === 1 ? rows[0]?.original : undefined;
      if (only !== undefined) return [[title, only === final ? "igual" : only, ...cells(rows)]];
      return [
        [title, `${rows.length} originales`, ...cells(rows)],
        ...rows
          .toSorted((a, b) => sum([b]).cents - sum([a]).cents)
          .map((row) => ["", row.original, ...cells([row])]),
      ];
    }),
    2,
  );
}

export function renderReport(plan: Plan, measured: Measurement): string {
  const { errors, warnings } = reviewPlan(plan, measured);
  const { review } = plan;
  return `# Reporte de la importación

## 1. ¿Cuadra?

${
  errors.length === 0
    ? "**Cuadra.** Los CSV suman lo esperado y la base quedó con lo mismo."
    : `**No cuadra.** No se puede importar así:\n\n${list(errors)}`
}

${warnings.length > 0 ? `Avisos que no impiden importar:\n\n${list(warnings)}` : "Sin avisos."}

## 2. Totales por año

«En la base» más «Como ajuste» debe dar lo del CSV. Los extras son los movimientos de \`config.json\` que Notion no tenía: van aparte y no se restan de nada.

${totalsTable(plan, measured)}

${adjustmentsTable(plan, measured)}

## 3. Saldos

${table(
  ["Cuenta", "Saldo", "Esperado", "Diferencia"],
  measured.accounts.map(({ name, cents }) => {
    const expected = plan.expected.balances[name];
    return expected === undefined
      ? [name, money(cents), "—", "—"]
      : [name, money(cents), money(expected), money(cents - expected)];
  }),
  1,
)}

## 4. Categorías

### Gastos

${categoriesTable(plan, "expense")}

### Ingresos

${categoriesTable(plan, "income")}

## 5. Para revisar

### Ajustes

${lines(review.adjustments)}

### Medios centavos

Uno baja y el siguiente sube, para que la suma no cambie.

${table(
  ["Fecha", "Nombre", "Cuentas", "Dónde", "En el CSV", "Quedó"],
  review.halfCents.map(({ date, name, accounts, where, mills, cents }) => [
    date,
    name,
    accounts,
    where,
    `$${(mills / 1000).toFixed(3)}`,
    money(cents),
  ]),
  4,
)}

### Montos en $0.00

${lines(review.zeros)}

### Ajustes en $0.00, que no entran

${lines(review.omitted)}

### Posibles duplicados

Mismo tipo, fecha, cuentas, monto y nombre. Entran todos.

${lines(review.duplicates.flat())}

### Columnas que se descartan y traían algo

${table(
  ["Archivo", "Columna", "Filas con contenido"],
  review.droppedColumns.map(({ file, column, rows }) => [file, column, rows]),
  2,
)}

### Sin movimientos

Cuentas:

${list(review.unusedAccounts)}

Categorías:

${list(review.unusedCategories)}

Plantillas sin un movimiento con su nombre:

${list(review.unmatchedTemplates)}
`;
}

/** El reporte cuando ni siquiera se pudo leer la entrada. */
export const renderFailure = (errors: string[]): string =>
  `# Reporte de la importación\n\n**No cuadra.** La entrada tiene errores:\n\n${list(errors)}\n`;

/** Lo que se imprime en la terminal. */
export function summarize(plan: Plan, measured: Measurement): string {
  const { errors, warnings } = reviewPlan(plan, measured);
  const problems = (title: string, items: string[]) =>
    items.length > 0 ? [`\n${title}`, ...items.map((item) => `- ${item}`)] : [];
  return [
    ...plan.years.map((year) => {
      const totals = CSV_TYPES.map(
        (type) => `${TYPE_NAMES[type]} ${show(plan.csv[year]?.[type] ?? NONE)}`,
      );
      return `${year}: ${totals.join(", ")}`;
    }),
    `Movimientos por importar: ${plan.data.movements.length}, con ${plan.data.accounts.length} cuentas, ${plan.data.categories.length} categorías y ${plan.data.templates.length} plantillas.`,
    ...problems("No cuadra:", errors),
    ...problems("Avisos:", warnings),
    errors.length === 0 ? "\nCuadra." : "",
  ].join("\n");
}
