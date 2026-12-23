import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchCard, CUT, type MarchCard, TODAY } from "./test/march-card.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("el día de corte es solo de crédito", () => {
  const NOT_CREDIT = failsWith(422, "statement_day_not_credit");

  test("no se pone al editar otra cuenta", async () => {
    const res = await my.accounts.edit(my.bank, { statementDay: 5 });

    expect(res).toMatchObject(NOT_CREDIT);
  });

  test("no se pone al crear otra cuenta", async () => {
    const res = await my.accounts.create({
      name: "X",
      kind: "cash",
      openingCents: 0,
      openingDate: CUT,
      statementDay: 5,
    });

    expect(res).toMatchObject(NOT_CREDIT);
  });

  test("se quita si la tarjeta deja de ser de crédito", async () => {
    const { body } = await my.accounts.edit(my.card, { kind: "checking" });

    expect(body).toMatchObject({ kind: "checking", statementDay: null });
  });
});

test("el día de corte no pasa del 28", async () => {
  const res = await my.accounts.edit(my.card, { statementDay: 29 });

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});

test("el día de corte se conserva al editar otra cosa", async () => {
  const { body } = await my.accounts.edit(my.card, { name: "Otra" });

  expect(body).toMatchObject({ name: "Otra", statementDay: 15 });
});

describe("sin día de corte", () => {
  beforeEach(async () => {
    await my.accounts.edit(my.card, { statementDay: null });
  });

  test("no hay cortes", async () => {
    const seen = await card.get();

    expect(seen).toMatchObject({
      owedCents: -OPENINGS.Tarjeta,
      currentStatement: null,
      nextStatement: null,
    });
  });

  test("no hay nada que comparar con el banco", async () => {
    const res = await card.capture(1);

    expect(res).toMatchObject(failsWith(422, "statement_not_found"));
  });
});

test("`today` no puede alejarse del día real", async () => {
  const res = await my.client.call("GET", `/cards/${my.card}?today=2026-04-10`);

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});
