import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { importMovements } from "../movements/test/import-movements.ts";
import { createLedger } from "../movements/test/ledger.ts";

test("la migración se aplica sobre una base que ya tiene movimientos y no los cambia", async () => {
  await reset();
  const index = env.TEST_MIGRATIONS.findIndex(({ name }) => name.includes("templates"));
  expect(index).toBeGreaterThan(0);
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, index));
  const my = await createLedger(await signedInClient("ana"));
  const { bank: accountId, food: categoryId } = my;
  const movement = { type: "expense" as const, date: "2026-02-01", accountId, categoryId };
  await importMovements(env.DB, my.client.userId, [
    { ...movement, cents: 100, name: "Uno" },
    { ...movement, cents: 200, name: "Dos" },
  ]);
  const rows = async () =>
    (await env.DB.prepare("SELECT * FROM movements ORDER BY id").all()).results;
  const before = await rows();

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

  expect(before).toHaveLength(2);
  expect(await rows()).toEqual(
    before.map((row) => ({ ...row, template_id: null, template_due_date: null })),
  );
  const { movements } = await my.page({ q: "uno" });
  expect(movements).toMatchObject([{ name: "Uno", templateId: null, templateDueDate: null }]);
});
