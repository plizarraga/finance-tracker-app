import { uniqueId } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";
import { templatesOf } from "../templates/test/templates-of.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

const DUE = "2026-03-31";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

/** Cómo guarda la bitácora el gasto de siempre. */
const saved = (change: Record<string, unknown> = {}) => ({
  type: "expense",
  date: "2026-03-10",
  cents: 1_000,
  accountId: my.bank,
  toAccountId: null,
  categoryId: my.food,
  name: "Tacos",
  note: "",
  templateId: null,
  templateDueDate: null,
  statementDate: null,
  ...change,
});

/** Registra el gasto de siempre y devuelve su id. */
const recorded = async () => (await my.create(my.expense({ name: "Tacos", note: "" }))).body.id;

test("registrar un movimiento deja quién, qué y cómo quedó", async () => {
  const { result, added } = await auditedBy(my.client, () =>
    my.create(my.expense({ name: "Tacos", note: "" })),
  );

  expect(added).toEqual([
    { who: "person", what: "movement.create", id: result.body.id, before: null, after: saved() },
  ]);
});

test("corregirlo guarda cómo era y cómo quedó", async () => {
  const id = await recorded();

  const { added } = await auditedBy(my.client, () =>
    my.edit(id, my.expense({ name: "Tacos", note: "", cents: 1_500 })),
  );

  expect(added).toEqual([
    {
      who: "person",
      what: "movement.edit",
      id,
      before: saved(),
      after: saved({ cents: 1_500 }),
    },
  ]);
});

test("borrarlo guarda cómo era", async () => {
  const id = await recorded();

  const { added } = await auditedBy(my.client, () => my.remove(id));

  expect(added).toEqual([
    { who: "person", what: "movement.delete", id, before: saved(), after: null },
  ]);
});

describe("lo que no cambia nada no deja fila", () => {
  test("repetir un alta", async () => {
    const expense = my.expense({ id: uniqueId() });
    await my.create(expense);

    const { result, added } = await auditedBy(my.client, () => my.create(expense));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("guardar un movimiento como estaba", async () => {
    const id = await recorded();

    const { result, added } = await auditedBy(my.client, () =>
      my.edit(id, my.expense({ name: "Tacos", note: "" })),
    );

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("borrar uno que ya no está", async () => {
    const id = await recorded();
    await my.remove(id);

    const { result, added } = await auditedBy(my.client, () => my.remove(id));

    expect(result.status).toBe(204);
    expect(added).toEqual([]);
  });

  test("un alta que se rechaza", async () => {
    const { result, added } = await auditedBy(my.client, () =>
      my.create(my.expense({ categoryId: my.salary })),
    );

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("una corrección que se rechaza", async () => {
    const id = await recorded();

    const { result, added } = await auditedBy(my.client, () =>
      my.edit(id, my.expense({ categoryId: my.salary })),
    );

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });
});

test("lo que hace una persona no aparece en la bitácora de otra", async () => {
  const beto = await signedInClient("beto");
  const id = await recorded();

  const { added } = await auditedBy(beto, () => my.remove(id));

  expect(added).toEqual([]);
});

test("registrar con una plantilla deja solo la fila del movimiento, aunque la plantilla avance", async () => {
  const templates = templatesOf(my);
  const { id: templateId } = await templates.createMonthly(DUE);
  const expense = templates.use(templateId, DUE);

  const { added } = await auditedBy(my.client, () => my.create(expense));

  expect(await templates.nextDateOf(templateId)).toBe("2026-04-30");
  expect(added).toMatchObject([
    { what: "movement.create", id: expense.id, after: { templateId, templateDueDate: DUE } },
  ]);
});

test("borrarlo regresa la plantilla y también deja solo la suya", async () => {
  const templates = templatesOf(my);
  const { id: templateId } = await templates.createMonthly(DUE);
  const expense = templates.use(templateId, DUE);
  await my.create(expense);

  const { added } = await auditedBy(my.client, () => my.remove(expense.id));

  expect(await templates.nextDateOf(templateId)).toBe(DUE);
  expect(added).toMatchObject([{ what: "movement.delete", id: expense.id, after: null }]);
});
