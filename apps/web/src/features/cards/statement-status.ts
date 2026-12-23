import type { CardStatement, Closing } from "contract";

export type StatementStatus =
  | { kind: "uncompared" }
  /** `cents` es la diferencia, en positivo; `payCents`, lo que falta pagar de lo que pide el banco. */
  | { kind: "asksLess" | "asksMore"; cents: number; payCents: number }
  | { kind: "toPay"; payCents: number }
  | { kind: "overpaid"; cents: number }
  | { kind: "paid" }
  /** Un corte en ceros o con saldo a favor. */
  | { kind: "nothingDue" };

/** En qué va un corte. Primero la diferencia: mientras no cuadre, lo que falta según la app no es de fiar. */
export function statementStatus(statement: CardStatement): StatementStatus {
  const { captured, askedCents, paidCents, remainingCents, overpaidCents } = statement;
  if (!captured) return { kind: "uncompared" };
  const { bankCents, differenceCents } = captured;
  if (differenceCents !== 0) {
    return {
      kind: differenceCents < 0 ? "asksLess" : "asksMore",
      cents: Math.abs(differenceCents),
      payCents: Math.max(0, bankCents - paidCents),
    };
  }
  if (remainingCents > 0) return { kind: "toPay", payCents: remainingCents };
  if (askedCents <= 0) return { kind: "nothingDue" };
  return overpaidCents > 0 ? { kind: "overpaid", cents: overpaidCents } : { kind: "paid" };
}

/** Cerrar un mes congela también todo lo anterior. */
export const isStatementClosed = (
  statementDate: string,
  closings: readonly Pick<Closing, "month" | "closedAt">[],
): boolean =>
  closings.some(({ month, closedAt }) => closedAt !== null && month >= statementDate.slice(0, 7));

/** Lo que falta pagar de un corte: de lo que pide el banco, si ya se capturó, o de lo registrado. */
export function payableCents(statement: CardStatement): number {
  const status = statementStatus(statement);
  return "payCents" in status ? status.payCents : statement.remainingCents;
}
