import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vite-plus/test";
import { createLedger, type Ledger } from "../../features/movements/test/ledger.ts";
import { auditLogOf } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

const run = (sql: string) => env.DB.prepare(sql).run();
const countOf = (table: string) =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");

test.each([
  ["cambiar", "UPDATE audit_logs SET after_state = NULL"],
  ["borrar", "DELETE FROM audit_logs"],
])("la base rechaza %s una fila de la bitácora", async (_what, sql) => {
  const before = await auditLogOf(my.client);

  await expect(run(sql)).rejects.toThrow("audit_logs es de solo añadir");

  expect(before).not.toEqual([]);
  expect(await auditLogOf(my.client)).toEqual(before);
});

test("borrar a la persona se lleva su bitácora y ninguna otra", async () => {
  const beto = await createLedger(await signedInClient("beto"));
  const others = await auditLogOf(beto.client);

  await env.DB.prepare("DELETE FROM user WHERE id = ?1").bind(my.client.userId).run();

  expect(await auditLogOf(my.client)).toEqual([]);
  expect(others).not.toEqual([]);
  expect(await auditLogOf(beto.client)).toEqual(others);
});

test("no quedan borradores después de escribir, tampoco si se rechaza", async () => {
  const { body } = await my.create(my.expense());
  await my.edit(body.id, my.expense({ cents: 1 }));
  await my.edit(body.id, my.expense({ categoryId: my.salary }));
  await my.remove(body.id);

  expect(await countOf("audit_drafts")).toBe(0);
});
