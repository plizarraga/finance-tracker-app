import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const JAN = "2026-01-31";
const FEB = "2026-02-28";

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

const set = (assignment: string) => env.DB.prepare(`UPDATE templates SET ${assignment}`).run();

test.each([
  ["name = ''", "templates_name"],
  ["type = 'adjustment', category_id = NULL", "templates_type"],
  ["cents = 0", "templates_cents"],
  ["cents = 1.5", "templates_cents"],
  ["to_account_id = account_id", "templates_to_account"],
  ["category_id = NULL", "templates_category"],
  ["repeat_months = 0", "templates_repeat_months"],
  ["anchor_day = 32", "templates_anchor_day"],
  ["next_date = '2026-02-30'", "templates_next_date"],
  ["next_date = NULL", "templates_schedule"],
  ["anchor_day = NULL", "templates_schedule"],
  ["repeat_months = NULL", "templates_schedule"],
  ["type = 'income'", "FOREIGN KEY"],
  ["account_id = 'x'", "FOREIGN KEY"],
])("la base rechaza %s", async (assignment, message) => {
  await templates.createMonthly(JAN);

  const update = set(assignment);

  await expect(update).rejects.toThrow(message);
});

test("la misma fecha de una plantilla no entra dos veces", async () => {
  const { id } = await templates.createMonthly(JAN);
  await my.create(templates.use(id, JAN));
  await my.create(templates.use(id, FEB));

  const update = env.DB.prepare("UPDATE movements SET template_due_date = ?1").bind(JAN).run();

  await expect(update).rejects.toThrow("UNIQUE");
});
