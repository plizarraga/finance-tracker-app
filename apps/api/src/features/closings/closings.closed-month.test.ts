import type { AccountChange } from "contract";
import { buildNewAccount, type MovementBody } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, OPENING, type Openings } from "../movements/test/ledger.ts";
import { ledgerTemplates } from "../templates/test/ledger-templates.ts";
import { createTemplates } from "../templates/test/templates.ts";
import { createMarchClosing, LAST_DAY, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  march = await createMarchClosing(my, LIMIT);
});
afterEach(() => {
  vi.useRealTimers();
});

const AFTER = "2026-04-01";
const CLOSED = failsWith(422, "month_closed");

describe("movimientos", () => {
  test("no deja crear, y dice qué hacer", async () => {
    await march.closeAll();

    const res = await my.create(my.expense({ date: LAST_DAY }));

    expect(res).toMatchObject(CLOSED);
    expect(res.body.error?.message).toBe(
      "Marzo de 2026 está cerrado, con todo lo anterior. Para cambiar algo de esas fechas, reabre primero ese mes.",
    );
  });

  test.each<[string, string, () => MovementBody]>([
    ["cambiar uno de ahí", LAST_DAY, () => my.expense({ date: LAST_DAY, note: "x" })],
    ["sacar uno de ahí", LAST_DAY, () => my.expense({ date: AFTER })],
    ["meter uno de después", AFTER, () => my.expense({ date: LAST_DAY })],
  ])("no deja %s", async (_, date, bodyOf) => {
    const { body } = await my.create(my.expense({ date }));
    await march.closeAll();

    const res = await my.edit(body.id, bodyOf());

    expect(res).toMatchObject(CLOSED);
  });

  test.each([
    ["ese mes", LAST_DAY],
    ["un mes anterior", "2026-01-05"],
  ])("no deja borrar uno de %s", async (_, date) => {
    const { body } = await my.create(my.expense({ date }));
    await march.closeAll();

    const res = await my.remove(body.id);

    expect(res).toMatchObject(CLOSED);
  });

  test("sí deja crear y cambiar los de después", async () => {
    await march.closeAll();

    const created = await my.create(my.expense({ date: AFTER }));
    const edited = await my.edit(created.body.id, my.expense({ date: "2026-04-02" }));

    expect([created.status, edited.status]).toEqual([201, 200]);
  });
});

describe("registrar con plantilla", () => {
  const DUE = "2026-02-28";
  const NEXT = "2026-03-28";

  /** Una plantilla mensual con febrero ya registrado, y el mes cerrado. */
  const registerAndClose = async () => {
    const templates = createTemplates(my.client);
    const make = ledgerTemplates(my);
    const { body: template } = await templates.create(make.monthly(DUE));
    const saved = make.use(template.id, DUE);
    const { status } = await my.create(saved);
    await march.closeAll();
    return { templates, saved, status, next: make.use(template.id, NEXT, { date: NEXT }) };
  };

  test("no deja, y la plantilla no avanza", async () => {
    const { templates, next } = await registerAndClose();

    const res = await my.create(next);

    expect(res).toMatchObject(CLOSED);
    expect(await templates.list()).toMatchObject([{ nextDate: NEXT }]);
  });

  test("repetir un alta que ya se había guardado sigue sin ser error", async () => {
    const { saved, status } = await registerAndClose();

    const again = await my.create(saved);

    expect([status, again.status]).toEqual([201, 200]);
  });

  test("no deja borrar lo registrado, y la plantilla no regresa", async () => {
    const { templates, saved } = await registerAndClose();

    const res = await my.remove(saved.id);

    expect(res).toMatchObject(CLOSED);
    expect(await templates.list()).toMatchObject([{ nextDate: NEXT }]);
  });
});

describe("cuentas", () => {
  test.each<AccountChange>([{ openingCents: 1 }, { openingDate: "2025-12-31" }])(
    "no deja cambiar la apertura con %o",
    async (change) => {
      await march.closeAll();

      const res = await my.accounts.edit(my.bank, change);

      expect(res).toMatchObject(CLOSED);
    },
  );

  test("sí deja cambiar lo demás, aunque mande la misma apertura", async () => {
    await march.closeAll();

    const { status } = await my.accounts.edit(my.bank, {
      name: "Otro",
      openingCents: OPENINGS.Débito,
      openingDate: OPENING,
    });

    expect(status).toBe(200);
  });

  test("no deja crear una que empiece ahí", async () => {
    await march.closeAll();

    const res = await my.accounts.create(buildNewAccount({ openingDate: LAST_DAY }));

    expect(res).toMatchObject(CLOSED);
  });

  test("sí deja crear una que empiece después", async () => {
    await march.closeAll();

    const { status } = await my.accounts.create(buildNewAccount({ openingDate: AFTER }));

    expect(status).toBe(201);
  });
});

test("sí deja pasar una compra a otro corte", async () => {
  await my.accounts.edit(my.card, { statementDay: 15 });
  const purchase = my.expense({ accountId: my.card, date: "2026-03-15" });
  const { body } = await my.create(purchase);
  await march.closeAll();

  const { status } = await march.cards.movePurchases(my.card, "2026-03-15", {
    movementIds: [body.id],
    to: "next",
  });

  expect(status).toBe(200);
});
