import { expect, test } from "vite-plus/test";
import type { ImportConfigInput, TemplateEntry } from "./config.ts";
import {
  buildAccountEntry,
  buildCategoryEntry,
  buildTemplateEntry,
} from "./import-config.factory.ts";
import { planOf, resultOf } from "./plan-of.ts";
import { baseConfig, baseRows, source } from "./test-source.ts";

const withTemplates = (...templates: TemplateEntry[]) =>
  source(baseRows(), baseConfig(), templates);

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

  const result = resultOf(source(baseRows(), config));

  expect(result).toEqual({ plan: undefined, errors: expect.stringMatching(message) });
});

test("un nombre puede ser gasto e ingreso a la vez", () => {
  const config = baseConfig();
  config.categories.push(buildCategoryEntry({ name: "Casa", kind: "income", from: ["Casa"] }));

  const { data } = planOf(source(baseRows(), config));

  expect(data.categories).toHaveLength(4);
});

test("una transferencia a la misma cuenta final es un error", () => {
  const config = baseConfig();
  config.accounts[0]?.from.push("Cartera");
  Object.assign(config.accounts[1] ?? {}, { from: [] });

  const result = resultOf(source(baseRows(), config));

  expect(result).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/transfers2025\.csv, fila 2: .*misma cuenta/),
  });
});

test("un gasto extra entra con su fecha, su monto y su nota", () => {
  const config = baseConfig();
  config.extra.push({
    type: "expense",
    date: "2025-06-02",
    cents: 800,
    account: "Nómina",
    category: "Casa",
    name: "Gas",
    note: "olvidado",
  });

  const { data } = planOf(source(baseRows(), config));

  const accountId = data.accounts.find((a) => a.name === "Nómina")?.id;
  const categoryId = data.categories.find((c) => c.name === "Casa")?.id;

  expect(data.movements.find((m) => m.name === "Gas")).toMatchObject({
    date: "2025-06-02",
    cents: 800,
    accountId,
    categoryId,
    note: "olvidado",
  });
});

test("una transferencia extra se suma en los extras de su año", () => {
  const config = baseConfig();
  config.extra.push({
    type: "transfer",
    date: "2025-06-01",
    cents: 700,
    account: "Nómina",
    toAccount: "Plástico",
    name: "Pago",
    note: "",
  });

  const { extras } = planOf(source(baseRows(), config));

  expect(extras["2025"]?.transfer).toEqual({ count: 1, cents: 700 });
});

test("una plantilla toma su último uso del movimiento con su nombre, y su día de la fecha", () => {
  const rent = buildTemplateEntry({ name: "RENTA", nextDate: "2027-01-31", pinned: true });

  const { data } = planOf(withTemplates(rent));

  const lastUsedAt = Date.parse("2026-01-03T17:00:00Z");

  expect(data.templates).toMatchObject([{ lastUsedAt, anchorDay: 31, pinned: true }]);
});

test("una plantilla sin fecha y sin movimientos con su nombre no tiene día ni último uso", () => {
  const other = buildTemplateEntry({ name: "Otra", repeatMonths: null, nextDate: null });

  const { data } = planOf(withTemplates(other));

  expect(data.templates).toMatchObject([{ lastUsedAt: null, anchorDay: null }]);
});

test.each<[string, Partial<TemplateEntry>, RegExp]>([
  ["una cuenta que no existe", { account: "Nadie" }, /plantillas\.json.*«Nadie»/],
  ["una categoría de otro tipo", { category: "Sueldo" }, /plantillas\.json.*«Sueldo»/],
  ["fecha y sin repetición", { repeatMonths: null }, /plantillas\.json.*repeatMonths/],
  ["monto en $0", { cents: 0 }, /plantillas\.json.*cents/],
  ["un campo de más", { extra: 1 } as unknown as Partial<TemplateEntry>, /plantillas\.json.*extra/],
])("una plantilla con %s detiene", (_, change, message) => {
  const input = withTemplates(buildTemplateEntry(change));

  const result = resultOf(input);

  expect(result).toEqual({ plan: undefined, errors: expect.stringMatching(message) });
});

test("dos plantillas no comparten clave", () => {
  const input = withTemplates(
    buildTemplateEntry({ key: "renta" }),
    buildTemplateEntry({ key: "renta" }),
  );

  const result = resultOf(input);

  expect(result).toEqual({ plan: undefined, errors: expect.stringMatching(/«renta»/) });
});
