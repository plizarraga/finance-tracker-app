import { env } from "cloudflare:workers";
import { type MovementFilters, TOTAL_GROUPS } from "contract";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { explain, findScans, queriesOn, recordQueries } from "../../test/record-queries.ts";
import { templatesOf } from "../templates/test/templates-of.ts";
import { exportMovements } from "./movement-export.ts";
import {
  findLargestMovements,
  findMovements,
  findSpendingHabits,
  sumMovements,
} from "./movements.repository.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

const TABLES = ["movements", "templates", "audit_logs", "audit_drafts"];
/** Con los alias que usan sus consultas. */
const TABLES_AND_ALIASES = [...TABLES, "m", "t"];

const { db, queries } = recordQueries(env.DB);
let my: Ledger;
beforeEach(async () => {
  queries.clear();
  my = await createLedger(await signedInClient("ana", db));
});

const startsWith = (sql: string) => expect.stringMatching(new RegExp(`^${sql}\\b`));

test.each(["movements m", "templates t"])(
  "la comprobación reconoce una consulta que recorre toda la tabla: %s",
  async (table) => {
    const scan = new Map([[`SELECT SUM(cents) FROM ${table} WHERE note = 'x'`, []]]);

    const scans = await findScans(env.DB, scan, TABLES_AND_ALIASES);

    expect(scans).toHaveLength(1);
  },
);

/** Escribe plantillas y registra con ellas, también lo que se rechaza y consulta el porqué. */
const writeTemplates = async () => {
  const templates = templatesOf(my);
  const DUE = "2026-03-31";
  const { id } = await templates.createMonthly(DUE);
  const use = templates.use(id, DUE);
  return [
    await templates.create(templates.template({ categoryId: my.salary })),
    await templates.edit(id, templates.monthly(DUE, { name: "Otra" })),
    await my.create(use),
    await my.create(templates.use(id, DUE)),
    await my.remove(use.id),
    await templates.skip(id, DUE),
    await my.client.call("GET", "/templates"),
    await templates.remove(id),
  ].map(({ status }) => status);
};

/** Escribe movimientos y renombra lo que usan, también lo que se rechaza y consulta el porqué. */
const writeMovements = async () => {
  const { body } = await my.create(my.expense());
  return [
    await my.edit(body.id, my.transfer()),
    await my.create(my.expense({ date: "2025-01-01" })),
    await my.create(my.expense({ categoryId: my.salary })),
    await my.accounts.edit(my.bank, { name: "Otra" }),
    await my.accounts.edit(my.bank, { openingDate: "2026-02-01" }),
    await my.categories.edit(my.food, { name: "Otra" }),
    await my.client.call("GET", "/accounts"),
    await my.remove(body.id),
  ].map(({ status }) => status);
};

test("las consultas de las plantillas no recorren una tabla completa", async () => {
  const statuses = await writeTemplates();

  const own = queriesOn(queries, TABLES);

  expect(statuses).toEqual([422, 200, 201, 409, 204, 200, 200, 204]);
  expect([...own.keys()]).toEqual(
    expect.arrayContaining([
      startsWith("INSERT INTO templates"),
      startsWith("UPDATE templates"),
      startsWith("DELETE FROM templates"),
    ]),
  );
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});

test("las consultas que escriben movimientos no recorren una tabla completa", async () => {
  const statuses = await writeMovements();

  const own = queriesOn(queries, TABLES);

  expect(statuses).toEqual([200, 422, 422, 200, 200, 200, 200, 204]);
  expect([...own.keys()]).toEqual(
    expect.arrayContaining([startsWith("UPDATE OR IGNORE accounts")]),
  );
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});

test("saber si una fecha ya se registró usa su índice, no los movimientos de la persona", async () => {
  await writeTemplates();
  const lookups = [...queries].filter(([sql]) => sql.includes("m.template_id ="));

  const plans = await Promise.all(lookups.map(([sql, values]) => explain(env.DB, sql, values)));

  expect(plans.length).toBeGreaterThanOrEqual(3);
  expect(plans.map((steps) => steps.join("\n"))).toEqual(
    plans.map(() => expect.stringContaining("movements_user_template_due_unique")),
  );
});

/** Todas las combinaciones de `options`: ninguna, cada una sola, y juntas de todas las formas. */
const combinationsOf = (options: MovementFilters[]) =>
  options.reduce<MovementFilters[]>(
    (combinations, option) => [
      ...combinations,
      ...combinations.map((combination) => ({ ...combination, ...option })),
    ],
    [{}],
  );

/** Las dos listas (la primera página y otra) y las cuatro sumatorias con esos filtros. */
const readWith = async (filters: MovementFilters) => {
  const { userId } = my.client;
  const cursor = `2026-05-05,0,${my.food}`;
  await findMovements(db, userId, { ...filters, limit: 50 });
  await findMovements(db, userId, { ...filters, limit: 50, cursor });
  await Promise.all(
    TOTAL_GROUPS.map((groupBy) => sumMovements(db, userId, { ...filters, groupBy })),
  );
};

test("ninguna lectura recorre una tabla completa, con cualquier combinación de filtros", async () => {
  const combinations = combinationsOf([
    { type: "expense" },
    { accountId: my.bank },
    { categoryId: my.food },
    { q: "pan dulce" },
    { from: "2026-01-01" },
    { to: "2026-12-31" },
  ]);
  queries.clear();

  await Promise.all(combinations.map(readWith));
  const own = queriesOn(queries, TABLES);

  expect(combinations).toHaveLength(64);
  expect(own.size).toBe(64 * 6);
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});

test("los más grandes de un mes y los hábitos de gasto solo leen los días que piden", async () => {
  const { userId } = my.client;
  const days = { from: "2026-03-01", to: "2026-03-31" };
  queries.clear();

  await findLargestMovements(db, userId, { type: "expense", ...days, limit: 5 });
  await findSpendingHabits(db, userId, days);
  const plans = await Promise.all(
    [...queries].map(([sql, values]) => explain(env.DB, sql, values)),
  );

  // Cualquiera de los dos índices por fecha sirve: lo que importa es que acoten los dos extremos.
  const boundedByDate = expect.stringMatching(
    / \(user_id=\?( AND type=\?)? AND date>\? AND date<\?\)$/,
  );
  expect(plans.map(([step]) => step)).toEqual([boundedByDate, boundedByDate]);
});

test("exportar no recorre los movimientos completos, ni con filtros ni al bajar todo", async () => {
  const { userId } = my.client;
  queries.clear();

  await exportMovements(db, userId, {});
  await exportMovements(db, userId, { q: "pan", from: "2026-01-01", to: "2026-12-31" });
  const own = queriesOn(queries, TABLES);

  // Las dos lecturas de movimientos, y la de las cuentas, que suma sus saldos.
  expect(own.size).toBe(3);
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});
