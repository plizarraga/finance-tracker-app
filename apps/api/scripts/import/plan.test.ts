import { idSchema } from "contract";
import { expect, test } from "vite-plus/test";
import type { ImportConfigInput, TemplateEntry } from "./config.ts";
import type { ImportSource } from "./plan.ts";
import {
  buildAccountEntry,
  buildCategoryEntry,
  buildTemplateEntry,
} from "./import-config.factory.ts";
import { planOf, resultOf } from "./plan-of.ts";
import { baseConfig, baseRows, byText, csv, source, url } from "./test-source.ts";

const row = (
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
const withExpenses = (...expense: string[][]) => {
  const rows = baseRows();
  rows["2026"] = { expense, income: [], transfer: [] };
  return source(rows);
};
const namesByCents = (input: ImportSource) =>
  planOf(input)
    .data.movements.filter((m) => m.date === "2026-01-05")
    .map((m) => [m.name, m.cents]);

test("el medio centavo baja en uno y sube en el siguiente: la suma del grupo es exacta", () => {
  const input = withExpenses(
    row("a", "$10.005"),
    row("b", "$10.005", { created: "January 5, 2026 9:01 AM" }),
    row("c", "$10.005", { created: "January 5, 2026 9:02 AM" }),
    row("d", "$10.005", { created: "January 5, 2026 9:03 AM" }),
    row("e", "$3.105", { account: "Cartera" }),
    row("f", "$3.105", { account: "Cartera", created: "January 5, 2026 9:01 AM" }),
  );
  expect(Object.fromEntries(namesByCents(input))).toEqual({
    a: 1000,
    b: 1001,
    c: 1000,
    d: 1001,
    e: 310,
    f: 311,
  });
  const { csv: totals, review } = planOf(input);
  expect(totals["2026"]?.expense).toEqual({ count: 6, cents: 4_623 });
  expect(review.halfCents).toHaveLength(6);
});

test("un medio centavo sin pareja no se puede cuadrar", () => {
  const alone = withExpenses(row("a", "$10.005"), row("b", "$10.005", { account: "Cartera" }));
  expect(resultOf(alone)).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/2026\/expenses2026\.csv, fila 2: .*medio centavo/),
  });
});

test("un gasto en $0 entra y se lista; un ajuste en $0 se omite y se lista", () => {
  const { data, review } = planOf(
    withExpenses(row("Gratis", "$0.00"), row("Nada", "$0.00", { category: "Ajuste (gasto)" })),
  );
  expect(data.movements.find((m) => m.name === "Gratis")).toMatchObject({
    type: "expense",
    cents: 0,
  });
  expect(data.movements.some((m) => m.name === "Nada")).toBe(false);
  expect(review.zeros.map((z) => z.name)).toEqual(["Gratis"]);
  expect(review.omitted.map((z) => z.name)).toEqual(["Nada"]);
});

test("las categorías de ajuste entran con signo y sin categoría", () => {
  const adjustments = planOf(source()).data.movements.filter((m) => m.type === "adjustment");
  expect(adjustments.map((m) => [m.name, m.cents, m.categoryId]).toSorted(byText)).toEqual([
    ["Cuadrar", -200, null],
    ["Cuadrar", 300, null],
  ]);
});

test("la nota viene de Notes, y se dice qué columnas con contenido se descartan", () => {
  const input = source();
  const year = input.years.find((y) => y.year === "2026");
  if (!year) throw new Error("falta el año");
  year.files.expense = csv("Name,Category,Account,Amount,Date,Created time,Notes,Debt,Loan", [
    [...row("Con nota", "$1.00"), "la nota", "algo", ""],
    [...row("Sin nota", "$1.00"), "", "", ""],
  ]);
  const { data, review } = planOf(input);
  expect(data.movements.find((m) => m.name === "Con nota")?.note).toBe("la nota");
  expect(review.droppedColumns).toEqual([
    { file: "2026/expenses2026.csv", column: "Debt", rows: 1 },
  ]);
});

test("los ids son válidos, no dependen de las URL y siguen el orden de creación en el día", () => {
  const rows = baseRows();
  const before = planOf(source(rows)).data;
  const expense = rows["2025"]?.expense[0];
  if (!expense) throw new Error("falta la fila");
  expense[1] = url("Casa", "otra");
  expense[2] = "Banco Uno";
  rows["2026"]?.expense.reverse();
  const after = planOf(source(rows)).data;
  expect(after.movements).toEqual(before.movements);

  for (const { id } of [...before.accounts, ...before.categories, ...before.movements]) {
    expect(idSchema.parse(id)).toBe(id);
  }
  const sameDay = planOf(
    withExpenses(
      row("tercero", "$1.00", { created: "February 1, 2026 1:00 PM" }),
      row("primero", "$1.00", { created: "January 5, 2026 9:00 AM" }),
      row("segundo", "$1.00", { created: "January 5, 2026 12:30 PM" }),
    ),
  ).data.movements.filter((m) => m.date === "2026-01-05");
  const names = sameDay.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map((m) => m.name);
  expect(names).toEqual(["primero", "segundo", "tercero"]);
  expect(sameDay.every((m) => m.id[14] === "7")).toBe(true);
});

test("dos filas idénticas son dos movimientos, y se avisa que pueden ser duplicados", () => {
  const { data, review } = planOf(
    withExpenses(
      row("Pan", "$1.00"),
      row("Pan", "$1.00"),
      row("PAN", "$1.00", { category: "Fonda" }),
      row("Pan", "$2.00"),
    ),
  );
  const refs = data.movements.map((m) => m.importRef);
  expect(new Set(refs).size).toBe(refs.length);
  expect(review.duplicates.map((group) => group.map((m) => m.name).toSorted())).toEqual([
    ["PAN", "Pan", "Pan"],
  ]);
});

test("los movimientos extra entran con sus cuentas y categoría finales", () => {
  const config = baseConfig();
  config.extra = [
    {
      type: "transfer",
      date: "2025-06-01",
      cents: 700,
      account: "Nómina",
      toAccount: "Plástico",
      name: "Pago",
      note: "",
    },
    {
      type: "expense",
      date: "2025-06-02",
      cents: 800,
      account: "Nómina",
      category: "Casa",
      name: "Gas",
      note: "olvidado",
    },
  ];
  const { data, extras } = planOf(source(baseRows(), config));
  expect(data.movements.find((m) => m.name === "Gas")).toMatchObject({
    cents: 800,
    note: "olvidado",
    date: "2025-06-02",
  });
  expect(extras["2025"]?.transfer).toEqual({ count: 1, cents: 700 });
});

test("una plantilla toma su último uso del movimiento con su nombre, y su día de la fecha", () => {
  const { data } = planOf(
    source(baseRows(), baseConfig(), [
      buildTemplateEntry(),
      buildTemplateEntry({ key: "otra", name: "Otra", repeatMonths: null, nextDate: null }),
    ]),
  );
  expect(data.templates[0]).toMatchObject({
    lastUsedAt: Date.parse("2026-01-03T17:00:00Z"),
    anchorDay: 31,
    pinned: true,
  });
  expect(data.templates[1]).toMatchObject({ lastUsedAt: null, anchorDay: null });
});

test("junta todos los errores de los archivos, con archivo, fila y motivo", () => {
  const { plan, errors } = resultOf(
    withExpenses(
      row("a", "12.00"),
      row("b", "$1.00", { date: "2026-01-05" }),
      row("c", "$1.00", { created: "ayer" }),
      row("d", "$1.00", { account: "" }),
      row("e", "$1.00", { category: `${url("Casa")}, ${url("Fonda")}` }),
      row("x".repeat(121), "$1.00"),
      row("g", "$1.00", { date: "December 31, 2025" }),
      ["h", "Casa"],
    ),
  );
  expect(plan).toBeUndefined();
  for (const [line, reason] of [
    [2, /«12.00»/],
    [3, /«2026-01-05»/],
    [4, /«ayer»/],
    [5, /Account.*vací/],
    [6, /Category.*más de una/],
    [7, /name/],
    [8, /2026/],
    [9, /columnas/],
  ] as const) {
    const found = errors
      .split("\n")
      .find((e) => e.includes(`2026/expenses2026.csv, fila ${line}:`));
    expect(found, `fila ${line}`).toMatch(reason);
  }
});

test("los nombres sin asignar se listan con su conteo", () => {
  const { plan, errors } = resultOf(
    withExpenses(
      row("a", "$1.00", { category: "Nueva" }),
      row("b", "$1.00", { category: "Nueva", account: "Otra" }),
    ),
  );
  expect(plan).toBeUndefined();
  expect(errors).toContain("«Nueva» (2)");
  expect(errors).toContain("«Otra» (1)");
});

test("detiene por un archivo o una columna que falta", () => {
  const input = source();
  for (const year of input.years) {
    if (year.year === "2025") year.files.income = undefined;
    else year.files.expense = csv("Name,Category,Amount,Date,Created time", []);
  }
  const { plan, errors } = resultOf(input);
  expect(plan).toBeUndefined();
  expect(errors).toContain("2025/incomes2025.csv: falta el archivo");
  expect(errors).toMatch(/2026\/expenses2026\.csv: falta la columna «Account»/);
  expect(resultOf({ ...input, years: [] })).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/año/),
  });
});

test("dos filas pegadas en el archivo no pasan como una, y se dicen todos los daños", () => {
  const input = source();
  const year = input.years.find((y) => y.year === "2026");
  if (!year?.files.income) throw new Error("falta el archivo");
  const [header, ...rest] = year.files.income.trimEnd().split("\n");
  const [first = "", second = ""] = rest;
  year.files.income = [header, `${first}ro"to${second}`, second.slice(0, 12), ...rest].join("\n");
  const { plan, errors } = resultOf(input);
  expect(plan).toBeUndefined();
  expect(errors).toMatch(/2026\/incomes2026\.csv, fila 2: .*comilla/);
  expect(errors).toMatch(/2026\/incomes2026\.csv, fila 2: .*columnas/);
  expect(errors).toMatch(/2026\/incomes2026\.csv, fila 3: .*columnas/);
});

test.each<[string, (config: ImportConfigInput) => unknown, RegExp]>([
  ["un campo de más", (c) => Object.assign(c, { otro: 1 }), /otro/],
  ["una zona horaria inventada", (c) => (c.timeZone = "Marte/Uno"), /timeZone/],
  [
    "un nombre de los CSV en dos cuentas",
    (c) => c.accounts.push(buildAccountEntry({ name: "Otra", from: ["Cartera"] })),
    /«Cartera».*dos/,
  ],
  [
    "una categoría que también es ajuste",
    (c) => c.adjustmentCategories.expense.push("Casa"),
    /«Casa».*dos/,
  ],
  [
    "dos cuentas con el mismo nombre",
    (c) => c.accounts.push(buildAccountEntry({ name: "Nómina" })),
    /«Nómina»/,
  ],
  [
    "dos cuentas que solo cambian en acentos",
    (c) => c.accounts.push(buildAccountEntry({ name: "nomina" })),
    /«nomina»/,
  ],
  [
    "dos categorías iguales",
    (c) => c.categories.push(buildCategoryEntry({ name: "Casa" })),
    /«Casa»/,
  ],
  ["un saldo esperado de otra cuenta", (c) => (c.expected.balances.Nadie = 1), /«Nadie»/],
  [
    "un extra con una cuenta que no existe",
    (c) =>
      c.extra.push({
        type: "adjustment",
        date: "2026-01-01",
        cents: 1,
        account: "Nadie",
        name: "",
        note: "",
      }),
    /«Nadie»/,
  ],
  [
    "un extra con categoría de otro tipo",
    (c) =>
      c.extra.push({
        type: "income",
        date: "2026-01-01",
        cents: 1,
        account: "Nómina",
        category: "Casa",
        name: "",
        note: "",
      }),
    /«Casa»/,
  ],
  [
    "un extra en $0",
    (c) =>
      c.extra.push({
        type: "expense",
        date: "2026-01-01",
        cents: 0,
        account: "Nómina",
        category: "Casa",
        name: "",
        note: "",
      }),
    /cents/,
  ],
])("la configuración no admite %s", (_, change, message) => {
  const config = baseConfig();
  change(config);
  expect(resultOf(source(baseRows(), config))).toEqual({
    plan: undefined,
    errors: expect.stringMatching(message),
  });
});

test("un nombre puede ser gasto e ingreso a la vez", () => {
  const config = baseConfig();
  config.categories.push(buildCategoryEntry({ name: "Casa", kind: "income", from: ["Casa"] }));
  expect(planOf(source(baseRows(), config)).data.categories).toHaveLength(4);
});

test("una transferencia a la misma cuenta final es un error", () => {
  const config = baseConfig();
  config.accounts[0]?.from.push("Cartera");
  if (config.accounts[1]) config.accounts[1].from = [];
  expect(resultOf(source(baseRows(), config))).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/transfers2025\.csv, fila 2: .*misma cuenta/),
  });
});

test.each([
  [buildTemplateEntry({ account: "Nadie" }), /«Nadie»/],
  [buildTemplateEntry({ category: "Sueldo" }), /«Sueldo»/],
  [buildTemplateEntry({ repeatMonths: null }), /repeatMonths/],
  [buildTemplateEntry({ cents: 0 }), /cents/],
  [buildTemplateEntry({ extra: 1 } as unknown as Partial<TemplateEntry>), /extra/],
])("una plantilla mal escrita detiene (%#)", (bad, message) => {
  const { plan, errors } = resultOf(source(baseRows(), baseConfig(), [bad]));
  expect(plan).toBeUndefined();
  expect(errors).toMatch(message);
  expect(errors).toMatch(/plantillas\.json/);
});

test("dos plantillas no comparten clave", () => {
  const twice = [buildTemplateEntry(), buildTemplateEntry()];
  expect(resultOf(source(baseRows(), baseConfig(), twice))).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/«renta»/),
  });
});
