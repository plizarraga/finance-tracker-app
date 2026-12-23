import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchCard, type MarchCard, TODAY } from "./test/march-card.ts";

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

test("sin límite no hay disponible", async () => {
  const seen = await card.get();

  expect(seen).toMatchObject({ limitCents: null, limits: [], availableCents: null });
});

describe("con tres límites, uno de ellos futuro", () => {
  const setThree = async () => {
    await card.setLimit("2026-01-01", 100_000);
    await card.setLimit(TODAY, 150_000);
    return card.setLimit("2026-04-20", 200_000);
  };

  test("los devuelve del más reciente al más viejo", async () => {
    const { status, body } = await setThree();

    expect(status).toBe(200);
    expect(body.limits.map(({ cents }) => cents)).toEqual([200_000, 150_000, 100_000]);
  });

  test.each([
    ["el que empieza hoy", TODAY, 150_000],
    ["un día antes, el anterior", "2026-04-01", 100_000],
  ])("vale el último que ya aplica: %s", async (_, today, limitCents) => {
    await setThree();

    const seen = await card.get(today);

    expect(seen).toMatchObject({ limitCents, availableCents: limitCents + OPENINGS.Tarjeta });
  });

  test("no cambian los saldos", async () => {
    await setThree();

    const balances = await my.balances();

    expect(balances).toEqual(OPENINGS);
  });
});

test("repetir la fecha lo corrige", async () => {
  await card.setLimit("2026-01-01", 100_000);

  const { body } = await card.setLimit("2026-01-01", 90_000);

  expect(body.limits).toEqual([{ fromDate: "2026-01-01", cents: 90_000 }]);
});

test("se puede quitar, y repetirlo no es error", async () => {
  await card.setLimit("2026-01-01", 100_000);

  const removed = await card.removeLimit("2026-01-01");
  const again = await card.removeLimit("2026-01-01");

  expect(removed).toEqual({ status: 200, body: { limits: [] } });
  expect(again).toEqual(removed);
});
