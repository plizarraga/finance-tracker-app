import { env } from "cloudflare:workers";
import { movementSchema, type Template, templateSchema } from "contract";
import {
  buildNewTransferTemplate,
  type ExpenseTemplateBody,
  type TemplateBody,
} from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { ledgerTemplates } from "./test/ledger-templates.ts";
import { createTemplates } from "./test/templates.ts";

let my: Ledger;
let templates: ReturnType<typeof createTemplates>;
let make: ReturnType<typeof ledgerTemplates>;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = createTemplates(my.client);
  make = ledgerTemplates(my);
});

const JAN = "2026-01-31";
const FEB = "2026-02-28";
const MAR = "2026-03-31";
const APR = "2026-04-30";
/** Un id con buena forma que no es de nada. */
const NOTHING = "00000000-0000-4000-8000-000000000000";

const newMonthly = async (nextDate = JAN) => (await templates.create(make.monthly(nextDate))).body;
const nextDateOf = async (id: string) => (await templates.get(id)).nextDate;

describe("plantillas", () => {
  test("se crea sin monto ni fecha y devuelve la plantilla completa", async () => {
    const res = await templates.create(make.template({ name: " Gasolina ", cents: null }));
    expect(res.status).toBe(201);
    expect(templateSchema.parse(res.body)).toEqual({
      id: res.body.id,
      type: "expense",
      name: "Gasolina",
      cents: null,
      accountId: my.bank,
      toAccountId: null,
      categoryId: my.food,
      note: "",
      pinned: false,
      lastUsedAt: null,
      repeatMonths: null,
      anchorDay: null,
      nextDate: null,
    });
    expect(await templates.list()).toEqual([res.body]);
  });

  test("puede ser una transferencia fijada, cada año", async () => {
    const { bank: accountId, cash: toAccountId } = my;
    const body = buildNewTransferTemplate({
      name: "Ahorro",
      accountId,
      toAccountId,
      pinned: true,
    });
    const res = await templates.create({ ...body, repeatMonths: 12, nextDate: "2028-02-29" });
    expect(res).toMatchObject({ status: 201, body: { ...body, categoryId: null, anchorDay: 29 } });
    expect((await templates.skip(res.body.id, "2028-02-29")).body.template.nextDate).toBe(
      "2029-02-28",
    );
  });

  test("repetir el alta con el mismo id no duplica; con otros datos responde 409", async () => {
    const body = make.monthly(JAN, { id: crypto.randomUUID() });
    const replies = await Promise.all([templates.create(body), templates.create(body)]);
    expect(replies.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 201]);
    for (const change of [{ cents: 1 }, { pinned: true }, { nextDate: FEB }]) {
      expect(await templates.create({ ...body, ...change })).toMatchObject(
        failsWith(409, "id_already_used"),
      );
    }
    expect(await templates.list()).toEqual([replies[0].body]);
  });

  test("editar manda la plantilla completa y conserva el último uso", async () => {
    const { id } = await newMonthly();
    await my.create(make.use(id));
    const { lastUsedAt } = await templates.get(id);
    const res = await templates.edit(id, make.template({ name: "Internet", pinned: true }));
    expect(res).toMatchObject({
      status: 200,
      body: { name: "Internet", pinned: true, nextDate: null, repeatMonths: null, anchorDay: null },
    });
    expect(lastUsedAt).not.toBeNull();
    expect(res.body.lastUsedAt).toBe(lastUsedAt);
  });

  test("el día elegido solo cambia si cambia la fecha", async () => {
    const { id } = await newMonthly();
    await templates.skip(id, JAN);
    const edit = async (nextDate: string, change: Partial<ExpenseTemplateBody> = {}) =>
      (await templates.edit(id, make.monthly(nextDate, change))).body;
    expect(await edit(FEB, { name: "Otro", repeatMonths: 2 })).toMatchObject({ anchorDay: 31 });
    expect(await edit("2026-02-15")).toMatchObject({ anchorDay: 15 });
    expect(await edit(FEB)).toMatchObject({ anchorDay: 28 });
  });

  test("el día elegido se puede mandar junto con la fecha, al crear y al editar", async () => {
    const body = { ...make.monthly(FEB, { anchorDay: 31 }), id: crypto.randomUUID() };
    expect(await templates.create(body)).toMatchObject({ status: 201, body: { anchorDay: 31 } });
    expect((await templates.create(body)).status).toBe(200);
    const edit = async (change: Partial<ExpenseTemplateBody>) =>
      (await templates.edit(body.id, make.monthly(FEB, change))).body.anchorDay;
    expect(await edit({ anchorDay: 28 })).toBe(28);
    expect(await edit({ anchorDay: 31 })).toBe(31);
    expect((await templates.skip(body.id, FEB)).body.template.nextDate).toBe(MAR);
    expect((await templates.edit(body.id, make.monthly(FEB, { anchorDay: 27 }))).status).toBe(400);
  });

  test("una borrada se restaura con su día elegido y su último uso", async () => {
    const { id } = await newMonthly();
    await my.create(make.use(id, JAN));
    const { anchorDay, lastUsedAt, ...before } = await templates.get(id);
    await templates.remove(id);
    const again = make.monthly(FEB, {
      id,
      restore: true,
      anchorDay: anchorDay ?? undefined,
      lastUsedAt: lastUsedAt ?? undefined,
    });
    expect(await templates.create(again)).toEqual({
      status: 201,
      body: { ...before, anchorDay: 31, lastUsedAt },
    });
    expect(lastUsedAt).not.toBeNull();
  });

  test("borrar dos veces no es error y no toca sus movimientos", async () => {
    const { id } = await newMonthly();
    const { body } = await my.create(make.use(id, JAN));
    expect((await templates.remove(id)).status).toBe(204);
    expect((await templates.remove(id)).status).toBe(204);
    expect(await templates.list()).toEqual([]);
    expect((await my.page()).movements).toEqual([body]);
    expect((await my.remove(body.id)).status).toBe(204);
  });

  test("lo que no existe no se edita, ni se salta, ni se borra", async () => {
    const notFound = failsWith(404, "template_not_found");
    expect(await templates.edit(NOTHING, make.template())).toMatchObject(notFound);
    expect(await templates.skip(NOTHING, JAN)).toMatchObject(notFound);
    expect(await templates.remove("no-es-uuid")).toMatchObject(failsWith(404, "not_found"));
  });

  // El cuerpo es una función: las cuentas se crean al empezar cada caso.
  test.each<[string, () => TemplateBody, number, string]>([
    ["sin nombre", () => make.template({ name: "" }), 400, "invalid_request"],
    ["con fecha y sin repetirse", () => make.template({ nextDate: JAN }), 400, "invalid_request"],
    [
      "con una cuenta que no existe",
      () => make.template({ accountId: NOTHING }),
      404,
      "account_not_found",
    ],
    [
      "con una categoría que no existe",
      () => make.template({ categoryId: NOTHING }),
      404,
      "category_not_found",
    ],
    [
      "de gasto con una categoría de ingreso",
      () => make.template({ categoryId: my.salary }),
      422,
      "category_kind_mismatch",
    ],
    [
      "que transfiere a la misma cuenta",
      () =>
        buildNewTransferTemplate({
          name: "Celular",
          cents: 30_000,
          accountId: my.bank,
          toAccountId: my.bank,
        }),
      422,
      "same_account",
    ],
  ])("no crea una plantilla %s", async (_, bodyOf, status, code) => {
    expect(await templates.create(bodyOf())).toMatchObject(failsWith(status, code));
  });
});

describe("archivar", () => {
  test("la plantilla se conserva, se puede corregir y al registrar responde el error de siempre", async () => {
    const { body } = await templates.create(make.template({ accountId: my.cash }));
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    expect(await templates.list()).toEqual([body]);
    const renamed = make.template({ accountId: my.cash, name: "Otra" });
    expect((await templates.edit(body.id, renamed)).status).toBe(200);
    expect(await my.create(make.use(body.id, undefined, { accountId: my.cash }))).toMatchObject(
      failsWith(422, "account_archived"),
    );
    expect((await templates.get(body.id)).lastUsedAt).toBeNull();
  });

  test("no se crea ni se cambia hacia algo archivado", async () => {
    const { body } = await templates.create(make.template());
    const old = await my.category("Vieja");
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    await my.client.call("POST", `/categories/${old}/archive`);
    for (const [change, code] of [
      [{ accountId: my.cash }, "account_archived"],
      [{ categoryId: old }, "category_archived"],
    ] as const) {
      const input = make.template(change);
      expect(await templates.create(input)).toMatchObject(failsWith(422, code));
      expect(await templates.edit(body.id, input)).toMatchObject(failsWith(422, code));
    }
    expect(await templates.list()).toEqual([body]);
  });

  test("restaurar una borrada vale aunque lo suyo ya esté archivado", async () => {
    const { body } = await templates.create(make.template());
    await my.client.call("POST", `/accounts/${my.bank}/archive`);
    await my.client.call("POST", `/categories/${my.food}/archive`);
    await templates.remove(body.id);
    const again = make.template({ id: body.id });
    expect(await templates.create(again)).toMatchObject(failsWith(422, "account_archived"));
    expect(await templates.create({ ...again, restore: true })).toEqual({ status: 201, body });
  });
});

describe("registrar", () => {
  test("sin fecha guarda el movimiento con su plantilla y anota el uso", async () => {
    const { id } = await newMonthly();
    const res = await my.create(make.use(id, undefined, { name: "Recarga" }));
    expect(res.status).toBe(201);
    expect(movementSchema.parse(res.body)).toMatchObject({ templateId: id, templateDueDate: null });
    const template = await templates.get(id);
    expect(template.nextDate).toBe(JAN);
    expect(template.lastUsedAt).toBe(res.body.createdAt);
    expect((await my.page({ q: "recarga comida" })).movements).toEqual([res.body]);
  });

  test("con la fecha que tocaba avanza desde ella, no desde el día del registro", async () => {
    const { id } = await newMonthly();
    const res = await my.create(make.use(id, JAN, { date: "2026-03-10" }));
    expect(res.body).toMatchObject({ templateId: id, templateDueDate: JAN, date: "2026-03-10" });
    expect(await nextDateOf(id)).toBe(FEB);
  });

  test("varios meses atrasados se resuelven uno a la vez, sin perder el 31", async () => {
    const { id } = await newMonthly();
    for (const [due, next] of [
      [JAN, FEB],
      [FEB, MAR],
      [MAR, APR],
    ] as const) {
      expect((await my.create(make.use(id, due))).status).toBe(201);
      expect(await templates.get(id)).toMatchObject({ nextDate: next, anchorDay: 31 });
    }
  });

  test("con una fecha que ya no es la siguiente guarda el movimiento y no la mueve", async () => {
    const { id } = await newMonthly();
    await templates.skip(id, JAN);
    expect((await my.create(make.use(id, JAN))).status).toBe(201);
    expect(await nextDateOf(id)).toBe(FEB);
    await templates.edit(id, make.template());
    expect((await my.create(make.use(id, FEB))).status).toBe(201);
    expect(await nextDateOf(id)).toBeNull();
  });

  test("repetir la petición no avanza otra vez, ni siquiera si la fecha volvió a ser esa", async () => {
    const { id } = await newMonthly();
    const body = make.use(id, JAN);
    const replies = await Promise.all([my.create(body), my.create(body)]);
    expect(replies.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 201]);
    expect(await nextDateOf(id)).toBe(FEB);
    await templates.edit(id, make.monthly(JAN));
    expect((await my.create(body)).status).toBe(200);
    expect(await nextDateOf(id)).toBe(JAN);
  });

  test("el mismo id con otra plantilla u otra fecha responde 409", async () => {
    const [one, two] = [await newMonthly(), await newMonthly()];
    const body = make.use(one.id, JAN);
    await my.create(body);
    for (const change of [{ templateId: two.id }, { templateDueDate: FEB }]) {
      expect(await my.create({ ...body, ...change })).toMatchObject(
        failsWith(409, "id_already_used"),
      );
    }
    expect(await nextDateOf(one.id)).toBe(FEB);
    expect(await templates.get(two.id)).toEqual(two);
  });

  test("dos registros a la vez de la misma fecha dejan uno solo", async () => {
    const { id } = await newMonthly();
    const replies = await Promise.all([my.create(make.use(id, JAN)), my.create(make.use(id, JAN))]);
    expect(replies.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([201, 409]);
    expect(replies.find((r) => r.status === 409)).toMatchObject(
      failsWith(409, "template_already_recorded"),
    );
    expect((await my.page()).movements).toHaveLength(1);
    expect(await nextDateOf(id)).toBe(FEB);
  });

  test("una fecha ya registrada no cambia nada de la plantilla", async () => {
    const { id } = await newMonthly();
    await my.create(make.use(id, JAN));
    await templates.edit(id, make.monthly(JAN));
    const before = await templates.get(id);
    expect(await my.create(make.use(id, JAN))).toMatchObject(
      failsWith(409, "template_already_recorded"),
    );
    expect(await templates.get(id)).toEqual(before);
  });

  test("un movimiento rechazado no mueve la plantilla", async () => {
    const template = await newMonthly();
    expect(await my.create(make.use(template.id, JAN, { date: "2025-12-31" }))).toMatchObject(
      failsWith(422, "date_before_opening"),
    );
    expect(await templates.get(template.id)).toEqual(template);
  });

  test("si la plantilla ya no existe se guarda sin ella, y el reintento es el mismo registro", async () => {
    const { id } = await newMonthly();
    await my.create(make.use(id, JAN));
    await templates.remove(id);
    // La misma fecha que ya se pagó: sin plantilla no hay fecha que repetir.
    const body = make.use(id, JAN);
    const first = await my.create(body);
    expect(first).toMatchObject({ status: 201, body: { templateId: null, templateDueDate: null } });
    expect(await my.create(body)).toEqual({ status: 200, body: first.body });
  });

  test("el reintento también vale si la plantilla se borró después", async () => {
    const { id } = await newMonthly();
    const body = make.use(id, JAN);
    const first = await my.create(body);
    await templates.remove(id);
    expect(await my.create(body)).toEqual({ status: 200, body: first.body });
  });

  test("editar el movimiento conserva los dos campos y no toca la plantilla", async () => {
    const { id } = await newMonthly();
    const { body } = await my.create(make.use(id, JAN));
    const before = await templates.get(id);
    const res = await my.edit(body.id, my.transfer({ date: "2026-05-01" }));
    expect(res).toMatchObject({ status: 200, body: { templateId: id, templateDueDate: JAN } });
    expect(await templates.get(id)).toEqual(before);
  });
});

describe("borrar y deshacer", () => {
  let template: Template;
  let body: ReturnType<typeof make.use>;
  beforeEach(async () => {
    template = await newMonthly();
    body = make.use(template.id, JAN);
    await my.create(body);
  });

  test("si nadie la movió, la fecha vuelve, y deshacer la avanza otra vez", async () => {
    for (let round = 0; round < 2; round++) {
      await my.remove(body.id);
      expect(await templates.get(template.id)).toMatchObject({ nextDate: JAN, anchorDay: 31 });
      // Repetir el borrado no hace nada más.
      await my.remove(body.id);
      expect((await my.create(body)).status).toBe(201);
      expect(await nextDateOf(template.id)).toBe(FEB);
    }
  });

  test.each([
    ["otro registro", () => my.create(make.use(template.id, FEB)), MAR],
    ["un salto", () => templates.skip(template.id, FEB), MAR],
    ["una edición", () => templates.edit(template.id, make.monthly("2026-02-15")), "2026-02-15"],
    ["quitarle la fecha", () => templates.edit(template.id, make.template()), null],
  ])("si la movió %s, se queda donde está", async (_, move, expected) => {
    expect((await move()).status).toBeLessThan(300);
    await my.remove(body.id);
    expect(await nextDateOf(template.id)).toBe(expected);
    expect((await my.create(body)).status).toBe(201);
    expect(await nextDateOf(template.id)).toBe(expected);
  });

  test("un movimiento de solo lectura no se borra ni devuelve la fecha", async () => {
    // La API ya no deja mover la apertura por encima de un movimiento: se pone directo en la base.
    await env.DB.prepare("UPDATE accounts SET opening_date = '2026-06-01' WHERE id = ?1")
      .bind(my.bank)
      .run();
    expect(await my.remove(body.id)).toMatchObject(failsWith(422, "movement_read_only"));
    expect(await nextDateOf(template.id)).toBe(FEB);
  });

  test("borrar uno sin fecha no la mueve", async () => {
    const { body: loose } = await my.create(make.use(template.id));
    await my.remove(loose.id);
    expect(await nextDateOf(template.id)).toBe(FEB);
  });
});

describe("saltar", () => {
  test("dos toques no saltan dos", async () => {
    const { id } = await newMonthly();
    const replies = await Promise.all([templates.skip(id, JAN), templates.skip(id, JAN)]);
    for (const res of replies) {
      expect(res).toMatchObject({ status: 200, body: { template: { nextDate: FEB } } });
    }
    // Solo una de las dos dice que saltó: la otra no tiene nada que deshacer.
    expect(replies.filter((res) => res.body.skipped)).toHaveLength(1);
    expect(await nextDateOf(id)).toBe(FEB);
    expect((await my.page()).movements).toEqual([]);
  });

  test("con varios meses atrasados salta uno a la vez", async () => {
    const { id } = await newMonthly();
    expect((await templates.skip(id, JAN)).body.template.nextDate).toBe(FEB);
    expect((await templates.skip(id, FEB)).body.template.nextDate).toBe(MAR);
  });

  test("sin fecha la devuelve como está", async () => {
    const { body } = await templates.create(make.template());
    expect(await templates.skip(body.id, JAN)).toEqual({
      status: 200,
      body: { skipped: false, template: body },
    });
  });
});

test("dos personas: ninguna ve, usa, edita, avanza, salta ni borra lo de la otra", async () => {
  const mine = await newMonthly();
  const other = await createLedger(await signedInClient("beto"));
  const theirs = createTemplates(other.client);
  const { template, monthly, use } = ledgerTemplates(other);

  expect(await theirs.list()).toEqual([]);
  const notFound = failsWith(404, "template_not_found");
  expect(await theirs.edit(mine.id, template())).toMatchObject(notFound);
  expect(await theirs.skip(mine.id, JAN)).toMatchObject(notFound);
  expect((await theirs.remove(mine.id)).status).toBe(204);
  // Igual que si no existiera: su movimiento se guarda sin plantilla.
  const used = await other.create(use(mine.id, JAN));
  expect(used).toMatchObject({ status: 201, body: { templateId: null, templateDueDate: null } });
  expect(await theirs.create(template({ accountId: my.bank }))).toMatchObject(
    failsWith(404, "account_not_found"),
  );
  expect(await templates.list()).toEqual([mine]);

  // El mismo id sirve para las dos, y cada una avanza y devuelve solo la suya.
  await theirs.create(monthly(JAN, { id: mine.id }));
  const { body } = await other.create(use(mine.id, JAN));
  expect((await theirs.get(mine.id)).nextDate).toBe(FEB);
  expect(await templates.list()).toEqual([mine]);
  await my.create(make.use(mine.id, JAN));
  await other.remove(body.id);
  expect((await theirs.get(mine.id)).nextDate).toBe(JAN);
  expect(await nextDateOf(mine.id)).toBe(FEB);
});

describe("restricciones de la base", () => {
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
  ])("rechaza %s", async (assignment, message) => {
    await newMonthly();
    await expect(set(assignment)).rejects.toThrow(message);
  });

  test("la misma fecha de una plantilla no entra dos veces", async () => {
    const { id } = await newMonthly();
    await my.create(make.use(id, JAN));
    await my.create(make.use(id, FEB));
    await expect(
      env.DB.prepare("UPDATE movements SET template_due_date = ?1").bind(JAN).run(),
    ).rejects.toThrow("UNIQUE");
  });
});
