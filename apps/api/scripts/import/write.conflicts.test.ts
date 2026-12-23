import { env } from "cloudflare:workers";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { buildNewAccount, buildNewCategory } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { createAccounts } from "../../src/features/accounts/test/accounts.ts";
import { createCategories } from "../../src/features/categories/test/categories.ts";
import { buildImportedMovement } from "../../src/features/movements/test/imported-movement.factory.ts";
import { signedInClient, type TestClient } from "../../src/test/client.ts";
import { dataOf, dump, importFor, runInDb } from "./imported-db.ts";

let ana: TestClient;
let my: ReturnType<typeof importFor>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = importFor(ana);
});

const CLOSE_JANUARY = `INSERT INTO month_closings (user_id, month, closed_at, created_at, updated_at)
  SELECT id, '2026-01', 1, 1, 1 FROM user`;

/** Los datos de siempre con otra apertura en todas las cuentas: si algo se escribiera, se notaría. */
function dataWithOtherOpenings() {
  const data = dataOf();
  return { ...data, accounts: data.accounts.map((a) => ({ ...a, openingCents: 1 })) };
}

/** La base, con un cambio hecho en la app entre lo que lee la importación y lo que escribe. */
function interruptedBy(sql: string) {
  let batches = 0;
  let changed: Awaited<ReturnType<typeof dump>> | undefined;
  const db = new Proxy(env.DB, {
    get(target, key) {
      if (key === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          if (++batches === 2) {
            await runInDb(sql);
            changed = await dump();
          }
          return target.batch(statements);
        };
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  /** Cómo quedó la base con ese cambio, antes de que la importación escribiera. */
  const afterChange = () => {
    if (!changed) throw new Error("La importación nunca llegó a escribir");
    return changed;
  };
  return { db, afterChange };
}

test("con un mes cerrado se detiene y dice cuál", async () => {
  await my.run();
  await runInDb(CLOSE_JANUARY);
  const before = await dump();

  const again = my.run();

  await expect(again).rejects.toThrow("Enero de 2026 está cerrado");
  expect(await dump()).toEqual(before);
});

test.each([
  ["se cierra un mes", CLOSE_JANUARY],
  [
    "una compra cambia de corte",
    "UPDATE movements SET statement_date = '2026-03-15' WHERE name = 'Café'",
  ],
  ["una compra regresa a su corte", "UPDATE movements SET statement_date = NULL"],
  [
    "se edita algo importado",
    "UPDATE movements SET updated_at = updated_at + 1 WHERE name = 'Café'",
  ],
])("si justo antes de escribir %s, se deshace todo y pide repetirla", async (_, sql) => {
  await my.run();
  await runInDb("UPDATE movements SET statement_date = '2026-02-15' WHERE name = 'Renta'");
  const { db, afterChange } = interruptedBy(sql);

  const again = my.run(dataWithOtherOpenings(), db);

  await expect(again).rejects.toThrow(
    /^No se escribió nada: algo cambió en la app mientras se importaba\. Córrela otra vez\.$/,
  );
  expect(await dump()).toEqual(afterChange());
});

test("un fallo a la mitad no deja nada a medias", async () => {
  await my.run();
  const before = await dump();
  const data = dataWithOtherOpenings();
  const broken = buildImportedMovement({
    type: "adjustment",
    date: "2026-01-20",
    cents: 1,
    accountId: "no-existe",
  });

  const again = my.run({ ...data, movements: [...data.movements.slice(3), broken] });

  await expect(again).rejects.toThrow("FOREIGN KEY");
  expect(await dump()).toEqual(before);
});

test.each([
  ["movements", "Renta"],
  ["accounts", "Cartera"],
  ["categories", "Casa"],
])("se detiene si algo importado en %s se editó en la app", async (table, name) => {
  await my.run();
  await runInDb(`UPDATE ${table} SET updated_at = updated_at + 1 WHERE name = '${name}'`);
  const before = await dump();

  const again = my.run();

  await expect(again).rejects.toThrow(`«${name}»`);
  expect(await dump()).toEqual(before);
});

test("se detiene si la app ya tiene una cuenta y una categoría con nombres de la configuración", async () => {
  await createAccounts(ana).create(buildNewAccount({ name: "cartera" }));
  await createCategories(ana).create(buildNewCategory({ name: "Casa", kind: "expense" }));
  const before = await dump();

  const first = my.run();

  await expect(first).rejects.toThrow(/«cartera»[^]*«Casa»/);
  expect(await dump()).toEqual(before);
});

test("una categoría de la app con el mismo nombre y otro tipo no estorba", async () => {
  await createCategories(ana).create(buildNewCategory({ name: "Sueldo", kind: "expense" }));

  await my.run();

  const { categories } = await dump();
  const kinds = categories.filter((c) => c.name === "Sueldo").map((c) => c.kind);

  expect(new Set(kinds)).toEqual(new Set(["expense", "income"]));
});
