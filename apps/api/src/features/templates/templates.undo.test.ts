import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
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

/** La plantilla ya registrada en enero, y el movimiento con el que se registró. */
let id: string;
let use: ReturnType<LedgerTemplates["use"]>;
beforeEach(async () => {
  ({ id } = await templates.createMonthly(JAN));
  use = templates.use(id, JAN);
  await my.create(use);
});

describe("si nadie movió la fecha", () => {
  test("borrar el movimiento la regresa, y repetir el borrado no hace nada más", async () => {
    await my.remove(use.id);
    const removed = await templates.get(id);
    await my.remove(use.id);
    const removedTwice = await templates.get(id);

    expect(removed).toMatchObject({ nextDate: JAN, anchorDay: 31 });
    expect(removedTwice).toEqual(removed);
  });

  test("deshacer el borrado la avanza otra vez", async () => {
    await my.remove(use.id);

    const { status } = await my.create(use);

    expect(status).toBe(201);
    expect(await templates.nextDateOf(id)).toBe(FEB);
  });

  test("borrar y deshacer vale otra vez después de haberlo hecho", async () => {
    await my.remove(use.id);
    await my.create(use);

    await my.remove(use.id);
    const removed = await templates.get(id);
    const { status } = await my.create(use);

    expect(removed).toMatchObject({ nextDate: JAN, anchorDay: 31 });
    expect(status).toBe(201);
    expect(await templates.nextDateOf(id)).toBe(FEB);
  });
});

describe.each([
  ["otro registro", () => my.create(templates.use(id, FEB)), 201, MAR],
  ["un salto", () => templates.skip(id, FEB), 200, MAR],
  ["una edición", () => templates.edit(id, templates.monthly("2026-02-15")), 200, "2026-02-15"],
  ["quitarle la fecha", () => templates.edit(id, templates.template()), 200, null],
])("si la movió %s", (_, move, moveStatus, expected) => {
  test("borrar el movimiento no la cambia", async () => {
    const moved = await move();

    await my.remove(use.id);

    expect(moved.status).toBe(moveStatus);
    expect(await templates.nextDateOf(id)).toBe(expected);
  });

  test("deshacer el borrado tampoco la cambia", async () => {
    await move();
    await my.remove(use.id);

    const { status } = await my.create(use);

    expect(status).toBe(201);
    expect(await templates.nextDateOf(id)).toBe(expected);
  });
});

/**
 * Deja el movimiento en la historia de solo lectura. La API ya no deja mover la apertura por encima de un movimiento:
 * se pone directo en la base.
 */
const openBankAfterwards = () =>
  env.DB.prepare("UPDATE accounts SET opening_date = '2026-06-01' WHERE id = ?1")
    .bind(my.bank)
    .run();

test("un movimiento de solo lectura no se borra ni devuelve la fecha", async () => {
  await openBankAfterwards();

  const res = await my.remove(use.id);

  expect(res).toMatchObject(failsWith(422, "movement_read_only"));
  expect(await templates.nextDateOf(id)).toBe(FEB);
});

test("borrar uno sin fecha no la mueve", async () => {
  const { body: loose } = await my.create(templates.use(id));

  const { status } = await my.remove(loose.id);

  expect(status).toBe(204);
  expect(await templates.nextDateOf(id)).toBe(FEB);
});
