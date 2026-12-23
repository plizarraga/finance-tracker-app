import type { CardStatement } from "contract";

export type StatementStatus =
  | { kind: "uncompared" }
  /** `cents` es la diferencia, en positivo. */
  | { kind: "asksLess" | "asksMore"; cents: number }
  | { kind: "toPay" }
  | { kind: "overpaid"; cents: number }
  | { kind: "paid" }
  /** Un corte en ceros o con saldo a favor. */
  | { kind: "nothingDue" };

/** En qué va un corte. Primero la diferencia: mientras no cuadre, eso es lo que toca resolver. */
export function statementStatus(statement: CardStatement): StatementStatus {
  const { captured, askedCents, remainingCents, overpaidCents } = statement;
  if (!captured) return { kind: "uncompared" };
  const { differenceCents } = captured;
  if (differenceCents !== 0) {
    return {
      kind: differenceCents < 0 ? "asksLess" : "asksMore",
      cents: Math.abs(differenceCents),
    };
  }
  if (remainingCents > 0) return { kind: "toPay" };
  if (askedCents <= 0) return { kind: "nothingDue" };
  return overpaidCents > 0 ? { kind: "overpaid", cents: overpaidCents } : { kind: "paid" };
}
