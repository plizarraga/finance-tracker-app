import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vite-plus/test";
import { auditedBy, auditLogOf } from "../../src/test/audit-log.ts";
import { signedInClient, type TestClient } from "../../src/test/client.ts";
import { buildCategoryEntry } from "./import-config.factory.ts";
import { dataOf, idOf, importFor, runInDb } from "./imported-db.ts";
import { baseConfig, baseRows, cardConfig } from "./test-source.ts";

let ana: TestClient;
let my: ReturnType<typeof importFor>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = importFor(ana);
});

/** Cuántas filas hay de cada cosa. */
const tally = (entries: { what: string }[]) =>
  entries.reduce<Record<string, number>>(
    (counts, { what }) => ({ ...counts, [what]: (counts[what] ?? 0) + 1 }),
    {},
  );

test("la primera importación deja una fila por cada cosa que creó, a nombre de la importación", async () => {
  const { added } = await auditedBy(ana, () => my.run());

  expect(tally(added)).toEqual({
    "account.create": 3,
    "category.create": 3,
    "template.create": 1,
    "movement.create": 10,
  });
  expect(new Set(added.map(({ who }) => who))).toEqual(new Set(["import"]));
  expect(added.find(({ after }) => after?.name === "Nómina")).toMatchObject({
    id: await idOf("accounts", "Nómina"),
    before: null,
    after: { openingCents: 100_000 },
  });
});

test("el límite de una tarjeta que trae la configuración también deja su fila", async () => {
  const { added } = await auditedBy(ana, () => my.run(dataOf(baseRows(), cardConfig())));

  const accountId = await idOf("accounts", "Plástico");
  expect(added.filter(({ what }) => what.startsWith("credit_limit"))).toEqual([
    {
      who: "import",
      what: "credit_limit.create",
      id: `${accountId}/2026-01-01`,
      before: null,
      after: { accountId, fromDate: "2026-01-01", cents: 90_000 },
    },
  ]);
});

test("repetirla no agrega ninguna, aunque borre y vuelva a meter los movimientos", async () => {
  const config = baseConfig();
  config.categories.push(buildCategoryEntry({ name: "Vieja", archived: true }));
  await my.run(dataOf(baseRows(), config));

  const { added } = await auditedBy(ana, () => my.run(dataOf(baseRows(), config)));

  expect(added).toEqual([]);
});

test("corregir un monto en otra exportación es un movimiento que se va y otro que entra", async () => {
  const rows = baseRows();
  rows["2026"]?.expense[0]?.splice(3, 1, "$11.00");
  await my.run();

  const { added } = await auditedBy(ana, () => my.run(dataOf(rows)));

  expect(added).toHaveLength(2);
  expect(added).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        what: "movement.delete",
        before: expect.objectContaining({ cents: 1_000 }),
        after: null,
      }),
      expect.objectContaining({
        what: "movement.create",
        before: null,
        after: expect.objectContaining({ cents: 1_100 }),
      }),
    ]),
  );
});

test("archivar una categoría desde la configuración es un cambio de la importación", async () => {
  const config = baseConfig();
  const withCategory = (archived: boolean) =>
    dataOf(baseRows(), {
      ...config,
      categories: [...config.categories, buildCategoryEntry({ name: "Vieja", archived })],
    });
  await my.run(withCategory(false));

  const { added } = await auditedBy(ana, () => my.run(withCategory(true)));

  expect(added).toMatchObject([
    {
      who: "import",
      what: "category.edit",
      before: { archived: false },
      after: { archived: true },
    },
  ]);
});

test("una importación que se detiene no deja filas", async () => {
  await my.run();
  await runInDb("UPDATE movements SET updated_at = updated_at + 1 WHERE name = 'Café'");
  const before = await auditLogOf(ana);

  await expect(my.run()).rejects.toThrow("No se escribió nada");

  expect(await auditLogOf(ana)).toEqual(before);
});

const MANY = 3_000;

test("caben miles de movimientos con notas largas, y repetirlos no agrega filas", async () => {
  const base = dataOf();
  const [first] = base.movements;
  if (!first) throw new Error("La exportación de prueba no trae movimientos");
  const movements = Array.from({ length: MANY }, (_, n) => ({
    ...first,
    id: `${first.id.slice(0, -4)}${n.toString(16).padStart(4, "0")}`,
    importRef: `inventado-${n}`,
    note: "nota ".repeat(100).trim(),
  }));
  const data = { ...base, movements };

  const { added } = await auditedBy(ana, () => my.run(data));
  const { added: repeated } = await auditedBy(ana, () => my.run(data));

  expect(tally(added)["movement.create"]).toBe(MANY);
  expect(repeated).toEqual([]);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM movements").first("n")).toBe(MANY);
}, 60_000);
