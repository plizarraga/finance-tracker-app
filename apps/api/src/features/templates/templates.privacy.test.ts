import type { Template } from "contract";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const JAN = "2026-01-31";
const FEB = "2026-02-28";

let ana: Ledger;
let beto: Ledger;
let anaTemplates: LedgerTemplates;
let betoTemplates: LedgerTemplates;
/** La plantilla de ana. */
let template: Template;
beforeEach(async () => {
  ana = await createLedger(await signedInClient("ana"));
  beto = await createLedger(await signedInClient("beto"));
  anaTemplates = templatesOf(ana);
  betoTemplates = templatesOf(beto);
  template = await anaTemplates.createMonthly(JAN);
});

test("otra persona no la ve", async () => {
  const list = await betoTemplates.list();

  expect(list).toEqual([]);
});

test.each([
  [
    "editarla",
    () => betoTemplates.edit(template.id, betoTemplates.template()),
    failsWith(404, "template_not_found"),
  ],
  ["saltarla", () => betoTemplates.skip(template.id, JAN), failsWith(404, "template_not_found")],
  ["borrarla", () => betoTemplates.remove(template.id), { status: 204 }],
  [
    "registrar con ella, que guarda el movimiento sin plantilla",
    () => beto.create(betoTemplates.use(template.id, JAN)),
    { status: 201, body: { templateId: null, templateDueDate: null } },
  ],
])("a otra persona le responde como si no existiera al %s", async (_, act, expected) => {
  const res = await act();

  expect(res).toMatchObject(expected);
  expect(await anaTemplates.list()).toEqual([template]);
});

test("no se crea con la cuenta de otra persona", async () => {
  const body = betoTemplates.template({ accountId: ana.bank });

  const res = await betoTemplates.create(body);

  expect(res).toMatchObject(failsWith(404, "account_not_found"));
});

describe("dos personas con el mismo id de plantilla", () => {
  beforeEach(async () => {
    await betoTemplates.create(betoTemplates.monthly(JAN, { id: template.id }));
  });

  test("registrar avanza solo la suya", async () => {
    await beto.create(betoTemplates.use(template.id, JAN));

    const nextDate = await betoTemplates.nextDateOf(template.id);

    expect(nextDate).toBe(FEB);
    expect(await anaTemplates.list()).toEqual([template]);
  });

  test("borrar el movimiento devuelve solo la suya", async () => {
    const { body } = await beto.create(betoTemplates.use(template.id, JAN));
    await ana.create(anaTemplates.use(template.id, JAN));
    await beto.remove(body.id);

    const betoDate = await betoTemplates.nextDateOf(template.id);
    const anaDate = await anaTemplates.nextDateOf(template.id);

    expect(betoDate).toBe(JAN);
    expect(anaDate).toBe(FEB);
  });
});
