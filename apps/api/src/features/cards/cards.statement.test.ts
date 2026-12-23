import { env } from "cloudflare:workers";
import { statementDateOf } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { statementDateSql } from "./statement-date.ts";
import { createMarchCard, CUT, type MarchCard, NEXT_CUT, TODAY } from "./test/march-card.ts";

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

/** El corte de cada fecha con cada día de corte, calculado por la base. */
const statementDatesInSql = async (dates: string[], days: number[]) => {
  const { results } = await env.DB.prepare(
    `SELECT d.value AS date, n.value AS day, ${statementDateSql("d.value", "n.value")} AS cut
     FROM json_each(?1) d, json_each(?2) n ORDER BY d.key, n.key`,
  )
    .bind(JSON.stringify(dates), JSON.stringify(days))
    .all<{ date: string; day: number; cut: string }>();
  return results;
};

test("el corte que calcula la base es el de contract", async () => {
  const days = [1, 15, 28];
  const dates = [
    "2026-12-31",
    "2027-01-01",
    "2027-02-28",
    "2028-02-29",
    "2027-03-15",
    "2027-03-16",
  ];

  const results = await statementDatesInSql(dates, days);

  expect(results).toHaveLength(18);
  expect(results).toEqual(
    dates.flatMap((date) => days.map((day) => ({ date, day, cut: statementDateOf(date, day) }))),
  );
});

describe("lo que pide el corte", () => {
  test("la compra del día del corte entra y la del siguiente no", async () => {
    await card.buy(CUT, 1_000);
    await card.buy("2026-03-16", 200);

    const seen = await card.get();

    expect(seen).toMatchObject({
      statementDay: 15,
      owedCents: 30_000 + 1_000 + 200,
      currentStatement: {
        date: CUT,
        askedCents: 30_000 + 1_000,
        remainingCents: 30_000 + 1_000,
        afterCents: 200,
        suggestedDueDate: "2026-03-31",
        captured: null,
      },
      nextStatement: { date: NEXT_CUT, suggestedDueDate: "2026-04-30" },
    });
  });

  test.each([
    ["antes del corte baja lo que pide", "2026-03-15", 10_000, 20_000, 0, 20_000, 0],
    ["después del corte, parcial", "2026-03-16", 10_000, 30_000, 10_000, 20_000, 0],
    ["después del corte, completo", "2026-03-20", 30_000, 30_000, 30_000, 0, 0],
    ["después del corte, de más", "2026-03-20", 34_000, 30_000, 34_000, 0, 4_000],
  ])("un pago %s", async (_, date, cents, askedCents, paidCents, remainingCents, overpaidCents) => {
    const amounts = { askedCents, paidCents, remainingCents, overpaidCents, afterCents: 5_000 };
    await card.buy("2026-03-18", 5_000);
    await card.pay(date, cents);

    const { owedCents, currentStatement } = await card.get();

    expect(currentStatement).toMatchObject(amounts);
    expect(owedCents).toBe(remainingCents - overpaidCents + 5_000);
  });

  test("devoluciones y ajustes cuentan por su fecha; el disponible sale por la misma puerta", async () => {
    const accountId = my.card;
    await my.create(my.income({ accountId, date: "2026-03-14", cents: 700 }));
    await my.create(my.adjustment({ accountId, date: "2026-03-17", cents: 50 }));
    await my.create(my.adjustment({ accountId, date: "2026-03-17", cents: -90 }));
    await my.create(
      my.transfer({ accountId, toAccountId: my.cash, date: "2026-03-10", cents: 2_000 }),
    );

    const { owedCents, currentStatement } = await card.get();

    expect(currentStatement).toMatchObject({
      askedCents: 30_000 - 700 + 2_000,
      paidCents: 50,
      afterCents: 90,
    });
    expect(owedCents).toBe(30_000 - 700 + 2_000 - 50 + 90);
  });

  test("sigue siendo el mismo aunque el día consultado sea anterior al de hoy", async () => {
    const yesterday = "2026-04-01";

    const { currentStatement } = await card.get(yesterday);

    expect(currentStatement?.date).toBe(CUT);
  });

  test("el día del corte todavía se ve el anterior", async () => {
    vi.setSystemTime(new Date(`${CUT}T18:00:00Z`));

    const seen = await card.get(CUT);

    expect(seen).toMatchObject({
      currentStatement: { date: "2026-02-15" },
      nextStatement: { date: CUT },
    });
  });
});
