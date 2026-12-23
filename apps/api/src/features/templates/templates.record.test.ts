import { movementSchema } from "contract";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const JAN = "2026-01-31";
const FEB = "2026-02-28";
const MAR = "2026-03-31";
const APR = "2026-04-30";

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

describe("sin fecha", () => {
  test("guarda el movimiento con su plantilla, y se puede buscar", async () => {
    const { id } = await templates.createMonthly(JAN);

    const res = await my.create(templates.use(id, undefined, { name: "Recarga" }));
    const { movements } = await my.page({ q: "recarga comida" });

    expect(res.status).toBe(201);
    expect(movementSchema.parse(res.body)).toMatchObject({ templateId: id, templateDueDate: null });
    expect(movements).toEqual([res.body]);
  });

  test("anota el uso y no mueve la siguiente fecha", async () => {
    const { id } = await templates.createMonthly(JAN);
    const { body } = await my.create(templates.use(id));

    const template = await templates.get(id);

    expect(template).toMatchObject({ nextDate: JAN, lastUsedAt: body.createdAt });
  });
});

test("con la fecha que tocaba avanza desde ella, no desde el día del registro", async () => {
  const { id } = await templates.createMonthly(JAN);
  const use = templates.use(id, JAN, { date: "2026-03-10" });

  const { body } = await my.create(use);

  expect(body).toMatchObject({ templateId: id, templateDueDate: JAN, date: "2026-03-10" });
  expect(await templates.nextDateOf(id)).toBe(FEB);
});

describe("una plantilla del día 31", () => {
  test.each([
    [JAN, FEB],
    [FEB, MAR],
    [MAR, APR],
  ])("al registrar el %s sigue el %s, sin perder el 31", async (due, next) => {
    const { body } = await templates.create(templates.monthly(due, { anchorDay: 31 }));

    const { status } = await my.create(templates.use(body.id, due));

    expect(status).toBe(201);
    expect(await templates.get(body.id)).toMatchObject({ nextDate: next, anchorDay: 31 });
  });

  test("con varios meses atrasados se resuelve uno a la vez", async () => {
    const { id } = await templates.createMonthly(JAN);

    await my.create(templates.use(id, JAN));
    await my.create(templates.use(id, FEB));
    await my.create(templates.use(id, MAR));

    expect(await templates.get(id)).toMatchObject({ nextDate: APR, anchorDay: 31 });
    expect((await my.page()).movements).toHaveLength(3);
  });
});

describe("con una fecha que ya no es la siguiente", () => {
  test("guarda el movimiento y no la mueve", async () => {
    const { id } = await templates.createMonthly(JAN);
    await templates.skip(id, JAN);

    const { status } = await my.create(templates.use(id, JAN));

    expect(status).toBe(201);
    expect(await templates.nextDateOf(id)).toBe(FEB);
  });

  test("si ya no tiene fecha, sigue sin tenerla", async () => {
    const { id } = await templates.createMonthly(JAN);
    await templates.edit(id, templates.template());

    const { status } = await my.create(templates.use(id, JAN));

    expect(status).toBe(201);
    expect(await templates.nextDateOf(id)).toBeNull();
  });
});

describe("repetir la petición", () => {
  test("dos a la vez avanzan una sola vez", async () => {
    const { id } = await templates.createMonthly(JAN);
    const use = templates.use(id, JAN);

    const [one, two] = await Promise.all([my.create(use), my.create(use)]);

    expect([one.status, two.status]).toEqual(expect.arrayContaining([200, 201]));
    expect(await templates.nextDateOf(id)).toBe(FEB);
  });

  test("no avanza ni siquiera si la fecha volvió a ser esa", async () => {
    const { id } = await templates.createMonthly(JAN);
    const use = templates.use(id, JAN);
    await my.create(use);
    await templates.edit(id, templates.monthly(JAN));

    const { status } = await my.create(use);

    expect(status).toBe(200);
    expect(await templates.nextDateOf(id)).toBe(JAN);
  });

  test("vale aunque la plantilla se haya borrado después", async () => {
    const { id } = await templates.createMonthly(JAN);
    const use = templates.use(id, JAN);
    const first = await my.create(use);
    await templates.remove(id);

    const again = await my.create(use);

    expect(again).toEqual({ status: 200, body: first.body });
  });

  test.each([
    ["otra plantilla", (other: string) => ({ templateId: other })],
    ["otra fecha", () => ({ templateDueDate: FEB })],
  ])("con %s responde 409 y no mueve ninguna", async (_, changeWith) => {
    const { id } = await templates.createMonthly(JAN);
    const other = await templates.createMonthly(JAN);
    const use = templates.use(id, JAN);
    await my.create(use);

    const res = await my.create({ ...use, ...changeWith(other.id) });

    expect(res).toMatchObject(failsWith(409, "id_already_used"));
    expect(await templates.nextDateOf(id)).toBe(FEB);
    expect(await templates.get(other.id)).toEqual(other);
  });
});

describe("una fecha ya registrada", () => {
  test("dos registros a la vez dejan uno solo", async () => {
    const { id } = await templates.createMonthly(JAN);

    const replies = await Promise.all([
      my.create(templates.use(id, JAN)),
      my.create(templates.use(id, JAN)),
    ]);

    expect(replies.toSorted((a, b) => a.status - b.status)).toMatchObject([
      { status: 201 },
      failsWith(409, "template_already_recorded"),
    ]);
    expect((await my.page()).movements).toHaveLength(1);
    expect(await templates.nextDateOf(id)).toBe(FEB);
  });

  test("no cambia nada de la plantilla", async () => {
    const { id } = await templates.createMonthly(JAN);
    await my.create(templates.use(id, JAN));
    await templates.edit(id, templates.monthly(JAN));
    const before = await templates.get(id);

    const res = await my.create(templates.use(id, JAN));

    expect(res).toMatchObject(failsWith(409, "template_already_recorded"));
    expect(await templates.get(id)).toEqual(before);
  });
});

test("un movimiento rechazado no mueve la plantilla", async () => {
  const template = await templates.createMonthly(JAN);

  const res = await my.create(templates.use(template.id, JAN, { date: "2025-12-31" }));

  expect(res).toMatchObject(failsWith(422, "date_before_opening"));
  expect(await templates.get(template.id)).toEqual(template);
});

test("si la plantilla ya no existe se guarda sin ella, aunque esa fecha ya se haya pagado", async () => {
  const { id } = await templates.createMonthly(JAN);
  await my.create(templates.use(id, JAN));
  await templates.remove(id);
  const use = templates.use(id, JAN);

  const first = await my.create(use);
  const again = await my.create(use);

  expect(first).toMatchObject({ status: 201, body: { templateId: null, templateDueDate: null } });
  expect(again).toEqual({ status: 200, body: first.body });
});

test("editar el movimiento conserva los dos campos y no toca la plantilla", async () => {
  const { id } = await templates.createMonthly(JAN);
  const { body } = await my.create(templates.use(id, JAN));
  const before = await templates.get(id);

  const res = await my.edit(body.id, my.transfer({ date: "2026-05-01" }));

  expect(res).toMatchObject({ status: 200, body: { templateId: id, templateDueDate: JAN } });
  expect(await templates.get(id)).toEqual(before);
});
