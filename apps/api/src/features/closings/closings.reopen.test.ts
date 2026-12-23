import type { Closing } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, type MarchClosing, MONTH, TODAY } from "./test/march-closing.ts";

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

test("un mes que no se ha empezado responde 404", async () => {
  const res = await march.reopen("2025-01");

  expect(res).toMatchObject(failsWith(404, "closing_not_found"));
});

test("reabierto, cuenta el límite de ahora y ya no cuadra", async () => {
  await march.closeAll();
  await march.cards.setLimit(my.card, "2026-01-01", 120_000);
  await march.reopen();

  const res = await march.close();

  expect(res).toMatchObject(failsWith(422, "accounts_not_reconciled"));
  expect((await march.get()).accounts.find((a) => a.accountId === my.card)).toMatchObject({
    bankCents: LIMIT + OPENINGS.Tarjeta - 120_000,
    expectedCents: OPENINGS.Tarjeta,
  });
});

describe("con febrero y marzo cerrados", () => {
  const FEBRUARY = "2026-02";
  let closed: Closing;
  beforeEach(async () => {
    vi.setSystemTime(new Date("2026-03-02T18:00:00Z"));
    await march.closeAll(FEBRUARY, "2026-03-02");
    vi.setSystemTime(new Date(`${TODAY}T18:00:00Z`));
    closed = await march.closeAll(MONTH);
  });

  test("no reabre febrero, y dice cuál va primero", async () => {
    const res = await march.reopen(FEBRUARY);

    expect(res).toMatchObject(failsWith(422, "later_month_closed"));
    expect(res.body.error?.message).toContain("Marzo de 2026");
  });

  test("reabre marzo con lo capturado, y repetirlo no es error", async () => {
    const reopened = await march.reopen(MONTH);
    const again = await march.reopen(MONTH);

    expect(reopened.body).toEqual({ ...closed, closedAt: null });
    expect(again.status).toBe(200);
  });

  test("con marzo reabierto deja registrar en marzo, y en febrero no", async () => {
    await march.reopen(MONTH);

    const inMarch = await my.create(my.expense({ date: "2026-03-10" }));
    const inFebruary = await my.create(my.expense({ date: "2026-02-28" }));

    expect(inMarch.status).toBe(201);
    expect(inFebruary).toMatchObject(failsWith(422, "month_closed"));
  });

  test("con marzo reabierto ya se puede reabrir febrero", async () => {
    await march.reopen(MONTH);

    const { status } = await march.reopen(FEBRUARY);

    expect(status).toBe(200);
    expect(await march.list()).toEqual([
      { month: MONTH, closedAt: null },
      { month: FEBRUARY, closedAt: null },
    ]);
  });
});
