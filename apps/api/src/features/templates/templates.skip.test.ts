import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const JAN = "2026-01-31";
const FEB = "2026-02-28";
const MAR = "2026-03-31";

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

test("dos toques no saltan dos, y solo uno dice que saltó", async () => {
  const { id } = await templates.createMonthly(JAN);

  const replies = await Promise.all([templates.skip(id, JAN), templates.skip(id, JAN)]);

  expect(replies).toMatchObject([
    { status: 200, body: { template: { nextDate: FEB } } },
    { status: 200, body: { template: { nextDate: FEB } } },
  ]);
  expect(replies.map(({ body }) => body.skipped)).toEqual(expect.arrayContaining([true, false]));
  expect(await templates.nextDateOf(id)).toBe(FEB);
});

test("no registra ningún movimiento", async () => {
  const { id } = await templates.createMonthly(JAN);

  const { body } = await templates.skip(id, JAN);

  expect(body.skipped).toBe(true);
  expect((await my.page()).movements).toEqual([]);
});

test("con varios meses atrasados salta uno a la vez", async () => {
  const { id } = await templates.createMonthly(JAN);

  const first = await templates.skip(id, JAN);
  const second = await templates.skip(id, FEB);

  expect(first.body.template.nextDate).toBe(FEB);
  expect(second.body.template.nextDate).toBe(MAR);
});

test("sin fecha la devuelve como está", async () => {
  const { body } = await templates.create(templates.template());

  const res = await templates.skip(body.id, JAN);

  expect(res).toEqual({ status: 200, body: { skipped: false, template: body } });
});
