import { env } from "cloudflare:workers";
import { describe, expect, test } from "vite-plus/test";
import { PERSON } from "../src/core/audit/audit.ts";
import { findAccounts } from "../src/features/accounts/accounts.repository.ts";
import { getCard } from "../src/features/cards/cards.service.ts";
import { findChanges } from "../src/features/assistants/assistant-changes.repository.ts";
import { undoChange } from "../src/features/assistants/assistant-records.service.ts";
import { findAssistants } from "../src/features/assistants/assistants.repository.ts";
import { findMovements, sumMovements } from "../src/features/movements/movements.repository.ts";
import { findTemplates } from "../src/features/templates/templates.repository.ts";
import { auditLogOf } from "../src/test/audit-log.ts";
import { runSql } from "../src/test/run-sql.ts";
import { blockersSql, buildDemoSql } from "./demo-sql.ts";
import { buildCreateUserSql } from "./user-sql.ts";

const TODAY = "2026-12-22";

const count = (where = "1") =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM movements WHERE ${where}`).first<number>("n");
const blockers = () => env.DB.prepare(blockersSql()).first();

async function withUser(): Promise<string> {
  await runSql(
    await buildCreateUserSql({
      email: "prueba@example.com",
      name: "Prueba",
      password: "una-clave-de-prueba",
    }),
  );
  const id = await env.DB.prepare("SELECT id FROM user").first<string>("id");
  if (!id) throw new Error("No se creó el usuario de prueba");
  return id;
}

const OTHER = "otra@example.com";

/** Un usuario más, como los que crea `e2e/`. */
async function withOtherUser(): Promise<string> {
  await runSql(
    await buildCreateUserSql(
      { email: OTHER, name: "Otra", password: "una-clave-de-prueba" },
      { allowOthers: true },
    ),
  );
  const id = await env.DB.prepare("SELECT id FROM user WHERE email = ?1")
    .bind(OTHER)
    .first<string>("id");
  if (!id) throw new Error("No se creó el otro usuario de prueba");
  return id;
}

/** Las tablas que llena la siembra. */
const SEEDED = [
  "accounts",
  "credit_limits",
  "categories",
  "templates",
  "movements",
  "assistants",
  "assistant_changes",
];

/** Todo lo sembrado de un usuario, por tabla. */
async function readSeeded(userId: string) {
  const tables = await env.DB.batch<Record<string, unknown>>(
    SEEDED.map((table) =>
      env.DB.prepare(`SELECT * FROM ${table} WHERE user_id = ?1 ORDER BY rowid`).bind(userId),
    ),
  );
  return new Map(SEEDED.map((table, i) => [table, tables[i]?.results ?? []]));
}

/** Lo que sí cambia entre dos siembras iguales: de quién son, la huella del asistente y la hora en que corrieron. */
const withoutOwner = (seeded: Awaited<ReturnType<typeof readSeeded>>) =>
  [...seeded].map(([table, rows]) => ({
    table,
    rows: rows.map((row) => ({
      ...row,
      user_id: null,
      token_hash: null,
      created_at: null,
      updated_at: null,
      archived_at: row.archived_at == null ? null : "archivada",
      last_used_at: table === "assistants" ? null : row.last_used_at,
    })),
  }));

type Range = { type: string; first: string; last: string };
/** El primer y el último día de cada tipo de movimiento. */
const rangesByType = async () => {
  const { results } = await env.DB.prepare(
    "SELECT type, MIN(date) AS first, MAX(date) AS last FROM movements GROUP BY type ORDER BY type",
  ).all<Range>();
  return results;
};

test("llena la cuenta con movimientos de los cuatro tipos, entre 2024 y hoy", async () => {
  await withUser();

  await runSql(buildDemoSql(TODAY));

  const ranges = await rangesByType();
  const outside = ranges.filter(({ first, last }) => first < "2024-01-01" || last > TODAY);

  expect(ranges.map(({ type }) => type)).toEqual(["adjustment", "expense", "income", "transfer"]);
  expect(outside).toEqual([]);
});

test("son unos 600 movimientos", async () => {
  await withUser();

  await runSql(buildDemoSql(TODAY));

  const total = await count();

  expect(total).toBeGreaterThan(550);
  expect(total).toBeLessThan(700);
});

test("hay movimientos sin nombre y con nombres largos", async () => {
  await withUser();

  await runSql(buildDemoSql(TODAY));

  expect(await count("name = ''")).toBeGreaterThan(0);
  expect(await count("length(name) > 60")).toBeGreaterThan(0);
});

test("hay una cuenta archivada en ceros y una de crédito con deuda", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const accounts = await findAccounts(env.DB, userId);
  const archived = accounts.filter((a) => a.archived);
  const credit = accounts.filter((a) => a.kind === "credit");

  expect(archived).toMatchObject([{ balanceCents: 0 }]);
  expect(credit).toHaveLength(1);
  expect(credit[0]?.balanceCents).toBeLessThan(0);
});

/** Con saldo en rojo, los datos no se parecerían a los de verdad. */
test("ninguna cuenta que no sea de crédito queda en rojo", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const accounts = await findAccounts(env.DB, userId);

  expect(accounts).not.toHaveLength(0);
  expect(accounts.filter((a) => a.kind !== "credit" && a.balanceCents < 0)).toEqual([]);
});

// El día 20 se paga lo del mes anterior: en cualquier día queda algo de este corte por pagar.
describe.each(["2026-12-12", "2026-12-13", "2026-12-22", "2027-01-05"])(
  "la tarjeta el %s",
  (today) => {
    /** La tarjeta de los datos de ese día, recién escritos. */
    const createDemoCard = async () => {
      const userId = await withUser();
      await runSql(buildDemoSql(today));
      const accounts = await findAccounts(env.DB, userId);
      const id = accounts.find((a) => a.kind === "credit")?.id ?? "";
      return getCard(env.DB, userId, id, today);
    };

    test("tiene límite y un corte por pagar", async () => {
      const card = await createDemoCard();

      expect(card.limitCents).toBe(50_000_00);
      expect(card.currentStatement?.remainingCents).toBeGreaterThan(0);
    });

    test("tiene compras a los dos lados del corte", async () => {
      const { currentStatement } = await createDemoCard();

      const onCutDay = await count(
        `date = '${currentStatement?.date}' AND name = 'Taxi de regreso'`,
      );

      expect(currentStatement?.afterCents).toBeGreaterThan(0);
      expect(onCutDay).toBe(1);
    });
  },
);

test.each([
  ["nombre", "taxi"],
  ["categoría", "restaurantes"],
  ["cuenta", "tarjeta azul"],
])("se encuentran por %s, como los de la API", async (_, q) => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));

  const page = await findMovements(env.DB, userId, { q, limit: 5 });

  expect(page.movements).toHaveLength(5);
});

test("no se encuentran por la mitad de una palabra", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));

  const sums = await sumMovements(env.DB, userId, { q: "axi", groupBy: "none" });

  expect(sums).toEqual([]);
});

test("correrlo otra vez el mismo día no duplica", async () => {
  await withUser();
  await runSql(buildDemoSql(TODAY));
  const before = await count();

  await runSql(buildDemoSql(TODAY));

  expect(before).toBeGreaterThan(0);
  expect(await count()).toBe(before);
});

test("correrlo otro día solo agrega lo nuevo", async () => {
  await withUser();
  await runSql(buildDemoSql("2026-12-10"));
  const before = (await count()) ?? 0;

  await runSql(buildDemoSql(TODAY));

  expect(await count("date <= '2026-12-10'")).toBe(before);
  expect(await count()).toBeGreaterThan(before);
});

test("crea al menos 15 plantillas, de los tres tipos y con todas las repeticiones", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const templates = await findTemplates(env.DB, userId);
  const types = new Set(templates.map(({ type }) => type));
  const repeats = new Set(templates.map(({ repeatMonths }) => repeatMonths));

  expect(templates.length).toBeGreaterThanOrEqual(15);
  expect(types).toEqual(new Set(["expense", "income", "transfer"]));
  expect(repeats).toEqual(new Set([null, 1, 6, 12]));
});

test("hay una plantilla para hoy y una atrasada", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const templates = await findTemplates(env.DB, userId);

  expect(templates.filter(({ nextDate }) => nextDate === TODAY)).toHaveLength(1);
  expect(templates.filter(({ nextDate }) => nextDate && nextDate < TODAY)).toHaveLength(1);
});

test("hay plantillas sin monto y una con la cuenta archivada", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const templates = await findTemplates(env.DB, userId);
  const archived = (await findAccounts(env.DB, userId)).find((account) => account.archived);

  expect(templates).toContainEqual(expect.objectContaining({ cents: null }));
  expect(templates.filter(({ accountId }) => accountId === archived?.id)).toHaveLength(1);
});

test("repetirlo otro día no duplica ni cambia las plantillas", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const before = await findTemplates(env.DB, userId);

  await runSql(buildDemoSql("2026-12-23"));

  expect(before).not.toHaveLength(0);
  expect(await findTemplates(env.DB, userId)).toEqual(before);
});

const changesOf = async (userId: string) =>
  (await findChanges(env.DB, userId, { limit: 100 })).changes;

test("hay un asistente que registró y corrigió, y su token no lo tiene nadie", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));

  const actions = new Set((await changesOf(userId)).map(({ action }) => action));
  const hash = await env.DB.prepare("SELECT token_hash FROM assistants").first<string>(
    "token_hash",
  );
  expect(await findAssistants(env.DB, userId)).toMatchObject([{ name: "Claude", canRecord: true }]);
  expect(actions).toEqual(new Set(["create", "edit"]));
  // La huella de un token son 64 dígitos hexadecimales: ninguno da esta.
  expect(hash).not.toMatch(/^[\da-f]{64}$/);
});

test.each(["create", "edit"])("lo que hizo con «%s» se puede deshacer", async (action) => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const change = (await changesOf(userId)).find((one) => one.action === action);

  const undone = await undoChange(
    env.DB,
    { id: change?.assistantId ?? "", userId },
    change?.id ?? "",
    PERSON,
  );

  expect(undone.alreadyUndone).toBe(false);
});

test("repetirlo no duplica lo que hizo ni revive lo que se deshizo", async () => {
  const userId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const [last] = await changesOf(userId);
  await undoChange(env.DB, { id: last?.assistantId ?? "", userId }, last?.id ?? "", PERSON);
  const before = await changesOf(userId);

  await runSql(buildDemoSql(TODAY));

  expect(before).not.toHaveLength(0);
  expect(await changesOf(userId)).toEqual(before);
});

test("los datos inventados no fingen bitácora, ni al repetirlo", async () => {
  const userId = await withUser();

  await runSql(buildDemoSql(TODAY));
  await runSql(buildDemoSql(TODAY));

  expect(await count()).not.toBe(0);
  expect(await auditLogOf({ userId })).toEqual([]);
});

test("sus propios movimientos no estorban para volver a correrlo", async () => {
  await withUser();

  await runSql(buildDemoSql("2024-02-01"));

  expect(await blockers()).toEqual({ users: 1, movements: 0, names: 0 });
});

test("con un movimiento ajeno lo detecta y no escribe nada", async () => {
  await withUser();
  await runSql(buildDemoSql("2024-02-01"));
  await env.DB.prepare(
    "UPDATE movements SET source = 'app' WHERE id = (SELECT MIN(id) FROM movements)",
  ).run();
  const before = await count();

  await runSql(buildDemoSql(TODAY));

  expect(await blockers()).toMatchObject({ movements: 1 });
  expect(await count()).toBe(before);
});

test("detecta una cuenta ajena con el mismo nombre que una de prueba", async () => {
  await withUser();

  await env.DB.prepare(
    `INSERT INTO accounts (id, user_id, name, name_search, kind, opening_cents, opening_date,
         earns_yield, sort_order, created_at, updated_at)
       SELECT 'x', id, 'Efectivo', 'efectivo', 'cash', 0, '2024-01-01', 0, 0, 0, 0 FROM user`,
  ).run();

  expect(await blockers()).toEqual({ users: 1, movements: 0, names: 1 });
});

test("con dos usuarios y sin elegir a uno no escribe nada", async () => {
  await withUser();
  await withOtherUser();

  await runSql(buildDemoSql(TODAY));

  expect(await blockers()).toMatchObject({ users: 2 });
  expect(await count()).toBe(0);
});

test("el usuario elegido recibe lo mismo que el primero, que no cambia", async () => {
  const firstId = await withUser();
  await runSql(buildDemoSql(TODAY));
  const first = await readSeeded(firstId);
  const otherId = await withOtherUser();

  await runSql(buildDemoSql(TODAY, { onlyFor: OTHER }));

  expect([...first].filter(([, rows]) => rows.length === 0)).toEqual([]);
  expect(withoutOwner(await readSeeded(otherId))).toEqual(withoutOwner(first));
  expect(await readSeeded(firstId)).toEqual(first);
});

test("un movimiento ajeno de otro usuario no estorba al elegido", async () => {
  await withUser();
  await runSql(buildDemoSql("2024-02-01"));
  await env.DB.prepare("UPDATE movements SET source = 'app'").run();
  const otherId = await withOtherUser();

  await runSql(buildDemoSql("2024-02-01", { onlyFor: OTHER }));

  expect(await count(`user_id = '${otherId}'`)).toBeGreaterThan(0);
});

test("un movimiento ajeno del elegido impide sembrarlo", async () => {
  await withUser();
  await withOtherUser();
  await runSql(buildDemoSql("2024-02-01", { onlyFor: OTHER }));
  await env.DB.prepare(
    "UPDATE movements SET source = 'app' WHERE id = (SELECT MIN(id) FROM movements)",
  ).run();
  const before = await count();

  await runSql(buildDemoSql(TODAY, { onlyFor: OTHER }));

  expect(before).toBeGreaterThan(0);
  expect(await count()).toBe(before);
});
