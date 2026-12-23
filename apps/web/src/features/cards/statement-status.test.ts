import { expect, test } from "vite-plus/test";
import { statementStatus } from "./statement-status.ts";
import { buildCaptured, buildStatement } from "./test/card.factory.ts";

const captured = buildCaptured({ bankCents: 451_900 });

test.each([
  [
    "sin comparar enseña lo registrado hasta el corte, aunque ya se haya pagado algo",
    { paidCents: 100_000, remainingCents: 351_900 },
    { kind: "uncompared" },
  ],
  [
    "si el banco pide menos, la app tiene de más",
    { captured: buildCaptured({ bankCents: 433_900, differenceCents: -18_000 }) },
    { kind: "asksLess", cents: 18_000 },
  ],
  [
    "si pide más, falta registrar algo",
    { captured: buildCaptured({ bankCents: 461_900, differenceCents: 10_000 }) },
    { kind: "asksMore", cents: 10_000 },
  ],
  ["cuadrada queda por pagar", { captured }, { kind: "toPay" }],
  [
    "con un pago parcial sigue por pagar",
    { captured, paidCents: 51_900, remainingCents: 400_000 },
    { kind: "toPay" },
  ],
  ["pagada", { captured, remainingCents: 0, paidCents: 451_900 }, { kind: "paid" }],
  [
    "pagada de más dice cuánto",
    { captured, remainingCents: 0, paidCents: 456_900, overpaidCents: 5_000 },
    { kind: "overpaid", cents: 5_000 },
  ],
  [
    "un corte en ceros no pide nada",
    { askedCents: 0, remainingCents: 0, captured: buildCaptured({ bankCents: 0 }) },
    { kind: "nothingDue" },
  ],
  [
    "un corte con saldo a favor no pide nada",
    {
      askedCents: -5_000,
      remainingCents: 0,
      overpaidCents: 5_000,
      captured: buildCaptured({ bankCents: -5_000 }),
    },
    { kind: "nothingDue" },
  ],
] as const)("%s", (_, change, expected) => {
  expect(statementStatus(buildStatement(change))).toEqual(expected);
});
