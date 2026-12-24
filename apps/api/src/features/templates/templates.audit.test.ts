import { uniqueId } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const DUE = "2026-03-31";
const CONTENT = { note: "", pinned: false };

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

/** Cómo guarda la bitácora la plantilla mensual de siempre. */
const saved = () => ({
  type: "expense",
  name: "Celular",
  cents: 30_000,
  accountId: my.bank,
  toAccountId: null,
  categoryId: my.food,
  note: "",
  pinned: false,
  repeatMonths: 1,
  anchorDay: 31,
  nextDate: DUE,
});

/** Crea la plantilla mensual y devuelve su id. */
const created = async () => (await templates.create(templates.monthly(DUE, CONTENT))).body.id;

test("crear una plantilla deja cómo quedó", async () => {
  const { result, added } = await auditedBy(my.client, () =>
    templates.create(templates.monthly(DUE, CONTENT)),
  );

  expect(added).toEqual([
    { who: "person", what: "template.create", id: result.body.id, before: null, after: saved() },
  ]);
});

test("cambiarla guarda cómo era y cómo quedó", async () => {
  const id = await created();

  const { added } = await auditedBy(my.client, () =>
    templates.edit(id, templates.monthly(DUE, { ...CONTENT, cents: 35_000, pinned: true })),
  );

  expect(added).toEqual([
    {
      who: "person",
      what: "template.edit",
      id,
      before: saved(),
      after: { ...saved(), cents: 35_000, pinned: true },
    },
  ]);
});

test("saltar una fecha guarda la que tocaba y la siguiente", async () => {
  const id = await created();

  const { added } = await auditedBy(my.client, () => templates.skip(id, DUE));

  expect(added).toEqual([
    {
      who: "person",
      what: "template.skip",
      id,
      before: saved(),
      after: { ...saved(), nextDate: "2026-04-30" },
    },
  ]);
});

test("borrarla guarda cómo era", async () => {
  const id = await created();

  const { added } = await auditedBy(my.client, () => templates.remove(id));

  expect(added).toEqual([
    { who: "person", what: "template.delete", id, before: saved(), after: null },
  ]);
});

describe("lo que no cambia nada no deja fila", () => {
  test("repetir el alta", async () => {
    const template = { ...templates.monthly(DUE), id: uniqueId() };
    await templates.create(template);

    const { result, added } = await auditedBy(my.client, () => templates.create(template));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("guardar lo que ya tenía", async () => {
    const id = await created();

    const { result, added } = await auditedBy(my.client, () =>
      templates.edit(id, templates.monthly(DUE, CONTENT)),
    );

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("un cambio que se rechaza", async () => {
    const id = await created();

    const { result, added } = await auditedBy(my.client, () =>
      templates.edit(id, templates.monthly(DUE, { categoryId: my.salary })),
    );

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("saltar otra vez la misma fecha", async () => {
    const id = await created();
    await templates.skip(id, DUE);

    const { added } = await auditedBy(my.client, () => templates.skip(id, DUE));

    expect(await templates.nextDateOf(id)).toBe("2026-04-30");
    expect(added).toEqual([]);
  });

  test("borrar una que ya no está", async () => {
    const { result, added } = await auditedBy(my.client, () => templates.remove(uniqueId()));

    expect(result.status).toBe(204);
    expect(added).toEqual([]);
  });
});
