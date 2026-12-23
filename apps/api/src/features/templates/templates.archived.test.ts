import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "./test/templates-of.ts";

let my: Ledger;
let templates: LedgerTemplates;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  templates = templatesOf(my);
});

const ARCHIVED = failsWith(422, "account_archived");

describe("con su cuenta archivada", () => {
  test("se conserva y se puede corregir", async () => {
    const { body } = await templates.create(templates.template({ accountId: my.cash }));
    await my.accounts.archive(my.cash);
    const listed = await templates.list();

    const { status } = await templates.edit(
      body.id,
      templates.template({ accountId: my.cash, name: "Otra" }),
    );

    expect(listed).toEqual([body]);
    expect(status).toBe(200);
  });

  test("al registrar responde el error de siempre y no anota el uso", async () => {
    const { body } = await templates.create(templates.template({ accountId: my.cash }));
    await my.accounts.archive(my.cash);

    const res = await my.create(templates.use(body.id, undefined, { accountId: my.cash }));

    expect(res).toMatchObject(ARCHIVED);
    expect((await templates.get(body.id)).lastUsedAt).toBeNull();
  });
});

describe("hacia algo archivado", () => {
  /** Archiva Efectivo y una categoría, y da el cambio que apunta a cada una. */
  const archive = async () => {
    const old = await my.category("Vieja");
    await my.accounts.archive(my.cash);
    await my.categories.archive(old);
    return { account_archived: { accountId: my.cash }, category_archived: { categoryId: old } };
  };

  test.each(["account_archived", "category_archived"] as const)("no se crea: %s", async (code) => {
    const changes = await archive();

    const res = await templates.create(templates.template(changes[code]));

    expect(res).toMatchObject(failsWith(422, code));
    expect(await templates.list()).toEqual([]);
  });

  test.each(["account_archived", "category_archived"] as const)(
    "no se cambia: %s",
    async (code) => {
      const { body } = await templates.create(templates.template());
      const changes = await archive();

      const res = await templates.edit(body.id, templates.template(changes[code]));

      expect(res).toMatchObject(failsWith(422, code));
      expect(await templates.list()).toEqual([body]);
    },
  );
});

test("una borrada cuya cuenta y categoría se archivaron solo vuelve si se restaura", async () => {
  const { body } = await templates.create(templates.template());
  await my.accounts.archive(my.bank);
  await my.categories.archive(my.food);
  await templates.remove(body.id);
  const again = templates.template({ id: body.id });

  const created = await templates.create(again);
  const restored = await templates.create({ ...again, restore: true });

  expect(created).toMatchObject(ARCHIVED);
  expect(restored).toEqual({ status: 201, body });
});
