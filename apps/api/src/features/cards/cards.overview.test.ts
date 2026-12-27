import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import {
  createMarchCard,
  CUT,
  DUE_DATE,
  type MarchCard,
  NEXT_CUT,
  TODAY,
} from "./test/march-card.ts";

let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), {
    Débito: 100_000,
    Efectivo: 20_000,
    Tarjeta: -30_000,
  });
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

const listed = async (id = my.card, today?: string) =>
  (await my.accounts.list(today ?? TODAY)).find((account) => account.id === id);

test("cada tarjeta trae lo que falta pagar del corte, su límite y el siguiente corte", async () => {
  await card.setLimit("2026-01-01", 100_000);
  await card.buy("2026-03-10", 5_000);
  await card.buy("2026-03-20", 2_000);
  await card.pay("2026-03-25", 10_000);

  const account = await listed();

  expect(account).toMatchObject({
    balanceCents: -27_000,
    card: {
      limitCents: 100_000,
      statement: { remainingCents: 25_000, dueDate: DUE_DATE },
      nextStatementDate: NEXT_CUT,
    },
  });
});

test("las que no son de crédito no traen nada de tarjeta", async () => {
  const account = await listed(my.bank);

  expect(account?.card).toBeNull();
});

test("sin decir qué día es, como la pide una app de antes, llega sin los datos de tarjeta", async () => {
  const accounts = await my.accounts.list();

  expect(accounts).toHaveLength(3);
  expect(accounts.map((account) => account.card)).toEqual([null, null, null]);
});

test("un teléfono con la fecha mal puesta sigue viendo sus saldos", async () => {
  const account = await listed(my.card, "2031-01-01");

  expect(account?.balanceCents).toBe(-30_000);
});

test("un día que no existe se rechaza", async () => {
  const { status } = await my.client.call("GET", "/accounts?today=2026-02-31");

  expect(status).toBe(400);
});

test("ya comparado, mandan el monto y la fecha límite del banco", async () => {
  await card.prepareCaptured(33_000, { dueDate: "2026-04-04" });

  const account = await listed();

  expect(account?.card?.statement).toEqual({ remainingCents: 33_000, dueDate: "2026-04-04" });
});

test("sin límite ni día de corte, no inventa ninguno", async () => {
  await my.accounts.edit(my.card, { statementDay: null });

  const account = await listed();

  expect(account?.card).toEqual({ limitCents: null, statement: null, nextStatementDate: null });
});

test("si el último corte fue antes de la apertura, solo trae el siguiente", async () => {
  await my.accounts.edit(my.card, { openingDate: "2026-03-16" });

  const account = await listed();

  expect(account?.card).toMatchObject({ statement: null, nextStatementDate: NEXT_CUT });
});

test("con dos tarjetas, cada una trae lo suyo", async () => {
  const other = await my.account("Otra", {
    kind: "credit",
    openingCents: -7_000,
    statementDay: 20,
  });
  await card.setLimit("2026-01-01", 100_000);

  const cards = [await listed(), await listed(other)].map((account) => account?.card);

  expect(cards).toEqual([
    {
      limitCents: 100_000,
      statement: { remainingCents: 30_000, dueDate: DUE_DATE },
      nextStatementDate: NEXT_CUT,
    },
    {
      limitCents: null,
      statement: { remainingCents: 7_000, dueDate: DUE_DATE },
      nextStatementDate: "2026-04-20",
    },
  ]);
});

test("no cuenta las tarjetas ni los movimientos de otra persona", async () => {
  const beto = await createLedger(await signedInClient("beto"));
  await (await createMarchCard(beto)).buy("2026-03-10", 9_000);

  const account = await listed();

  expect(account?.card?.statement?.remainingCents).toBe(30_000);
});

describe("dice lo mismo que la pantalla de la tarjeta", () => {
  const CASES: [string, () => Promise<unknown>][] = [
    ["sin nada más que la apertura", async () => {}],
    [
      "con una compra el día del corte y otra al siguiente",
      async () => {
        await card.buy(CUT, 1_100);
        await card.buy("2026-03-16", 2_300);
      },
    ],
    [
      "con una compra pasada al siguiente corte",
      async () => {
        const id = await card.buy("2026-03-14", 400);
        await card.movePurchases([id]);
      },
    ],
    [
      "con una compra pasada desde el corte anterior",
      async () => {
        const id = await card.buy("2026-02-14", 700);
        await card.movePurchases([id], "next", "2026-02-15");
      },
    ],
    [
      "con devoluciones y ajustes antes y después del corte",
      async () => {
        for (const date of [CUT, "2026-03-17"]) {
          await my.create(my.income({ accountId: my.card, date, cents: 900 }));
          await my.create(my.adjustment({ accountId: my.card, date, cents: 250 }));
          await my.create(my.adjustment({ accountId: my.card, date, cents: -130 }));
        }
      },
    ],
    [
      "con una transferencia que sale de la tarjeta",
      async () => {
        await my.create(
          my.transfer({ date: "2026-03-12", cents: 600, accountId: my.card, toAccountId: my.cash }),
        );
      },
    ],
    [
      "pagada de más",
      async () => {
        await card.prepareCaptured(30_000);
        await card.pay("2026-03-20", 31_000);
      },
    ],
    [
      "con saldo a favor en el banco",
      async () => {
        await card.prepareCaptured(-500);
      },
    ],
    [
      "comparado un corte anterior, no el último",
      async () => {
        await card.prepareCaptured(20_000, { dueDate: "2026-02-28" }, "2026-02-15");
      },
    ],
    [
      "con un límite que cambió y otro que aún no empieza",
      async () => {
        await card.setLimit("2026-01-01", 50_000);
        await card.setLimit(TODAY, 60_000);
        await card.setLimit("2026-04-03", 70_000);
      },
    ],
  ];

  const DAYS = [TODAY, CUT, "2026-03-16"];

  test.each(CASES.flatMap(([name, prepare]) => DAYS.map((today) => ({ name, today, prepare }))))(
    "$name, el $today",
    async ({ today, prepare }) => {
      await prepare();
      vi.setSystemTime(`${today}T18:00:00Z`);
      const { limitCents, currentStatement, nextStatement } = await card.get(today);

      const account = await listed(my.card, today);

      expect(account?.card).toEqual({
        limitCents,
        statement: currentStatement && {
          remainingCents: currentStatement.remainingCents,
          dueDate: currentStatement.captured?.dueDate ?? currentStatement.suggestedDueDate,
        },
        nextStatementDate: nextStatement?.date,
      });
    },
  );
});
