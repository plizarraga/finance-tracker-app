import { templateSchema } from "contract";
import { buildNewTransferTemplate, type TemplateBody } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

const JAN = "2026-01-31";
const FEB = "2026-02-28";
const MAR = "2026-03-31";
/** Un id con buena forma que no es de nada. */
const NOTHING = "00000000-0000-4000-8000-000000000000";

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

const ID = "11111111-1111-4111-8111-111111111111";

describe("crear", () => {
  test("sin monto ni fecha devuelve la plantilla completa", async () => {
    const body = templates.template({ name: " Gasolina ", cents: null });

    const res = await templates.create(body);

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
    const body = buildNewTransferTemplate({
      accountId: my.bank,
      toAccountId: my.cash,
      pinned: true,
      repeatMonths: 12,
      nextDate: "2028-02-29",
    });

    const res = await templates.create(body);
    const skipped = await templates.skip(res.body.id, "2028-02-29");

    expect(res).toMatchObject({ status: 201, body: { ...body, categoryId: null, anchorDay: 29 } });
    expect(skipped.body.template.nextDate).toBe("2029-02-28");
  });

  test("dos altas a la vez con el mismo id dejan una sola", async () => {
    const body = templates.monthly(JAN, { id: ID });

    const [one, two] = await Promise.all([templates.create(body), templates.create(body)]);

    expect([one.status, two.status]).toEqual(expect.arrayContaining([200, 201]));
    expect(two.body).toEqual(one.body);
    expect(await templates.list()).toEqual([one.body]);
  });

  test.each([{ cents: 1 }, { pinned: true }, { nextDate: FEB }])(
    "con el mismo id y %o responde 409 y no la cambia",
    async (change) => {
      const body = templates.monthly(JAN, { id: ID });
      const first = await templates.create(body);

      const res = await templates.create({ ...body, ...change });

      expect(res).toMatchObject(failsWith(409, "id_already_used"));
      expect(await templates.list()).toEqual([first.body]);
    },
  );

  test("el día elegido se puede mandar junto con la fecha, y repetir el alta no es error", async () => {
    const body = templates.monthly(FEB, { id: ID, anchorDay: 31 });

    const created = await templates.create(body);
    const again = await templates.create(body);

    expect(created).toMatchObject({ status: 201, body: { anchorDay: 31 } });
    expect(again.status).toBe(200);
  });

  test.each<[string, () => TemplateBody, number, string]>([
    ["sin nombre", () => templates.template({ name: "" }), 400, "invalid_request"],
    [
      "con fecha y sin repetirse",
      () => templates.template({ nextDate: JAN }),
      400,
      "invalid_request",
    ],
    [
      "con una cuenta que no existe",
      () => templates.template({ accountId: NOTHING }),
      404,
      "account_not_found",
    ],
    [
      "con una categoría que no existe",
      () => templates.template({ categoryId: NOTHING }),
      404,
      "category_not_found",
    ],
    [
      "de gasto con una categoría de ingreso",
      () => templates.template({ categoryId: my.salary }),
      422,
      "category_kind_mismatch",
    ],
    [
      "que transfiere a la misma cuenta",
      () => buildNewTransferTemplate({ accountId: my.bank, toAccountId: my.bank }),
      422,
      "same_account",
    ],
  ])("no crea una plantilla %s", async (_, bodyOf, status, code) => {
    const res = await templates.create(bodyOf());

    expect(res).toMatchObject(failsWith(status, code));
  });
});

describe("editar", () => {
  test("manda la plantilla completa y conserva el último uso", async () => {
    const { id } = await templates.createMonthly(JAN);
    await my.create(templates.use(id));
    const { lastUsedAt } = await templates.get(id);

    const res = await templates.edit(id, templates.template({ name: "Internet", pinned: true }));

    expect(lastUsedAt).not.toBeNull();
    expect(res).toMatchObject({
      status: 200,
      body: {
        name: "Internet",
        pinned: true,
        nextDate: null,
        repeatMonths: null,
        anchorDay: null,
        lastUsedAt,
      },
    });
  });

  test("si la fecha queda igual, conserva el día elegido", async () => {
    const { id } = await templates.createMonthly(JAN);
    await templates.skip(id, JAN);
    const change = templates.monthly(FEB, { name: "Otro", repeatMonths: 2 });

    const { body } = await templates.edit(id, change);

    expect(body).toMatchObject({ nextDate: FEB, anchorDay: 31 });
  });

  test("si la fecha cambia, el día elegido es el de la nueva", async () => {
    const { id } = await templates.createMonthly(JAN);
    await templates.skip(id, JAN);

    const mid = await templates.edit(id, templates.monthly("2026-02-15"));
    const last = await templates.edit(id, templates.monthly(FEB));

    expect(mid.body.anchorDay).toBe(15);
    expect(last.body.anchorDay).toBe(28);
  });

  test("el día elegido se puede mandar con la misma fecha", async () => {
    const { body } = await templates.create(templates.monthly(FEB, { anchorDay: 31 }));

    const to28 = await templates.edit(body.id, templates.monthly(FEB, { anchorDay: 28 }));
    const to31 = await templates.edit(body.id, templates.monthly(FEB, { anchorDay: 31 }));
    const skipped = await templates.skip(body.id, FEB);

    expect([to28.body.anchorDay, to31.body.anchorDay]).toEqual([28, 31]);
    expect(skipped.body.template.nextDate).toBe(MAR);
  });

  test("rechaza un día elegido que no da esa fecha", async () => {
    const { id } = await templates.createMonthly(FEB);

    const res = await templates.edit(id, templates.monthly(FEB, { anchorDay: 27 }));

    expect(res).toMatchObject(failsWith(400, "invalid_request"));
  });
});

describe("borrar", () => {
  test("dos veces no es error", async () => {
    const { id } = await templates.createMonthly(JAN);

    const first = await templates.remove(id);
    const second = await templates.remove(id);

    expect([first.status, second.status]).toEqual([204, 204]);
    expect(await templates.list()).toEqual([]);
  });

  test("no toca sus movimientos, que se pueden borrar después", async () => {
    const { id } = await templates.createMonthly(JAN);
    const { body } = await my.create(templates.use(id, JAN));
    await templates.remove(id);

    const { movements } = await my.page();
    const removed = await my.remove(body.id);

    expect(movements).toEqual([body]);
    expect(removed.status).toBe(204);
  });

  test("se restaura con su día elegido y su último uso", async () => {
    const { id } = await templates.createMonthly(JAN);
    await my.create(templates.use(id, JAN));
    const before = await templates.get(id);
    await templates.remove(id);
    const lastUsedAt = before.lastUsedAt ?? undefined;
    const again = templates.monthly(FEB, { id, restore: true, anchorDay: 31, lastUsedAt });

    const res = await templates.create(again);

    expect(lastUsedAt).toBeDefined();
    expect(res).toEqual({ status: 201, body: { ...before, anchorDay: 31, lastUsedAt } });
  });
});

test.each([
  [
    "edita",
    () => templates.edit(NOTHING, templates.template()),
    failsWith(404, "template_not_found"),
  ],
  ["salta", () => templates.skip(NOTHING, JAN), failsWith(404, "template_not_found")],
  ["borra", () => templates.remove("no-es-uuid"), failsWith(404, "not_found")],
])("lo que no existe no se %s", async (_, act, expected) => {
  const res = await act();

  expect(res).toMatchObject(expected);
});
