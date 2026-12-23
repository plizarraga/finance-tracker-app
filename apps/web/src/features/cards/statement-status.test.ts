import { describe, expect, test } from "vite-plus/test";
import { statementStatus } from "./statement-status.ts";
import { buildCaptured, buildStatement } from "./test/card.factory.ts";

describe("en qué va un corte", () => {
  test("sin comparar enseña lo registrado hasta el corte, aunque ya se haya pagado algo", () => {
    const statement = buildStatement({ paidCents: 100_000, remainingCents: 351_900 });
    expect(statementStatus(statement)).toEqual({ kind: "uncompared" });
  });

  test("si el banco pide menos, la app tiene de más", () => {
    const captured = buildCaptured({ bankCents: 433_900, differenceCents: -18_000 });
    expect(statementStatus(buildStatement({ captured }))).toEqual({
      kind: "asksLess",
      cents: 18_000,
    });
  });

  test("si pide más, falta registrar algo", () => {
    const captured = buildCaptured({ bankCents: 461_900, differenceCents: 10_000 });
    expect(statementStatus(buildStatement({ captured }))).toEqual({
      kind: "asksMore",
      cents: 10_000,
    });
  });

  test("cuadrada queda por pagar, también después de un pago parcial", () => {
    const captured = buildCaptured({ bankCents: 451_900 });
    expect(statementStatus(buildStatement({ captured }))).toEqual({
      kind: "toPay",
    });
    const partial = buildStatement({ captured, paidCents: 51_900, remainingCents: 400_000 });
    expect(statementStatus(partial)).toEqual({ kind: "toPay" });
  });

  test("pagada, y pagada de más", () => {
    const captured = buildCaptured({ bankCents: 451_900 });
    const paid = { captured, remainingCents: 0 };
    expect(statementStatus(buildStatement({ ...paid, paidCents: 451_900 }))).toEqual({
      kind: "paid",
    });
    const over = buildStatement({ ...paid, paidCents: 456_900, overpaidCents: 5_000 });
    expect(statementStatus(over)).toEqual({ kind: "overpaid", cents: 5_000 });
  });

  test("un corte en ceros o con saldo a favor no pide nada", () => {
    const captured = buildCaptured({ bankCents: 0 });
    const empty = buildStatement({ askedCents: 0, remainingCents: 0, captured });
    expect(statementStatus(empty)).toEqual({ kind: "nothingDue" });
    const inFavor = buildStatement({
      askedCents: -5_000,
      remainingCents: 0,
      overpaidCents: 5_000,
      captured: buildCaptured({ bankCents: -5_000 }),
    });
    expect(statementStatus(inFavor)).toEqual({ kind: "nothingDue" });
  });
});
