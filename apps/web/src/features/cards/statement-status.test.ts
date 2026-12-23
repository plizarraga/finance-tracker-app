import { describe, expect, test } from "vite-plus/test";
import { isStatementClosed, statementStatus } from "./statement-status.ts";
import { makeCaptured, makeStatement } from "./test/card.factory.ts";

describe("en qué va un corte", () => {
  test("sin comparar enseña lo registrado hasta el corte, aunque ya se haya pagado algo", () => {
    const statement = makeStatement({ paidCents: 100_000, remainingCents: 351_900 });
    expect(statementStatus(statement)).toEqual({ kind: "uncompared" });
  });

  test("si el banco pide menos, la app tiene de más, y solo se debe pagar lo que pide", () => {
    const captured = makeCaptured(433_900, { differenceCents: -18_000 });
    expect(statementStatus(makeStatement({ captured }))).toEqual({
      kind: "asksLess",
      cents: 18_000,
      payCents: 433_900,
    });
  });

  test("si pide más, falta registrar algo", () => {
    const captured = makeCaptured(461_900, { differenceCents: 10_000 });
    expect(statementStatus(makeStatement({ captured, paidCents: 61_900 }))).toEqual({
      kind: "asksMore",
      cents: 10_000,
      payCents: 400_000,
    });
  });

  test("cuadrada dice lo que falta, también después de un pago parcial", () => {
    const captured = makeCaptured(451_900);
    expect(statementStatus(makeStatement({ captured }))).toEqual({
      kind: "toPay",
      payCents: 451_900,
    });
    const partial = makeStatement({ captured, paidCents: 51_900, remainingCents: 400_000 });
    expect(statementStatus(partial)).toEqual({ kind: "toPay", payCents: 400_000 });
  });

  test("pagada, y pagada de más", () => {
    const captured = makeCaptured(451_900);
    const paid = { captured, remainingCents: 0 };
    expect(statementStatus(makeStatement({ ...paid, paidCents: 451_900 }))).toEqual({
      kind: "paid",
    });
    const over = makeStatement({ ...paid, paidCents: 456_900, overpaidCents: 5_000 });
    expect(statementStatus(over)).toEqual({ kind: "overpaid", cents: 5_000 });
  });

  test("un corte en ceros o con saldo a favor no pide nada", () => {
    const captured = makeCaptured(0);
    const empty = makeStatement({ askedCents: 0, remainingCents: 0, captured });
    expect(statementStatus(empty)).toEqual({ kind: "nothingDue" });
    const inFavor = makeStatement({
      askedCents: -5_000,
      remainingCents: 0,
      overpaidCents: 5_000,
      captured: makeCaptured(-5_000),
    });
    expect(statementStatus(inFavor)).toEqual({ kind: "nothingDue" });
  });
});

test("el corte de un mes cerrado, o de uno anterior, ya no se cambia", () => {
  expect(isStatementClosed("2026-12-12", [])).toBe(false);
  expect(isStatementClosed("2026-12-12", [{ month: "2026-11", closedAt: 1 }])).toBe(false);
  expect(isStatementClosed("2026-12-12", [{ month: "2026-12", closedAt: null }])).toBe(false);
  expect(isStatementClosed("2026-12-12", [{ month: "2026-12", closedAt: 1 }])).toBe(true);
  expect(isStatementClosed("2026-12-12", [{ month: "2027-01", closedAt: 1 }])).toBe(true);
});
