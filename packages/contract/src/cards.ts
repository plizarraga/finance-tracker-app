import { formatMoney } from "./money.ts";
import { nextDueDate } from "./templates.ts";

/** El corte `months` meses después, o antes si es negativo. */
export const shiftStatementDate = (statementDate: string, months: number): string =>
  nextDueDate(statementDate, months, Number(statementDate.slice(8)));

/** El corte en que entra una compra: el primer día de corte en o después de su fecha. */
export function statementDateOf(date: string, statementDay: number): string {
  const inSameMonth = `${date.slice(0, 8)}${String(statementDay).padStart(2, "0")}`;
  return inSameMonth >= date ? inSameMonth : shiftStatementDate(inSameMonth, 1);
}

/** El último corte ya pasado. El de hoy no cuenta: todavía recibe compras. */
export const lastStatementDate = (today: string, statementDay: number): string =>
  shiftStatementDate(statementDateOf(today, statementDay), -1);

/** `askedCents` es lo registrado en la app hasta el corte; solo hace falta mientras no se compara. */
type StatementAmounts = { paidCents: number } & (
  | { bankCents: number; askedCents?: number }
  | { bankCents: number | null; askedCents: number }
);

/**
 * Lo que falta pagar de un corte; negativo es lo que se pagó de más. Ya comparado manda lo que pide el banco:
 * es lo que evita intereses, aunque a la app le falte o le sobre algo.
 */
export const statementPendingCents = (statement: StatementAmounts): number =>
  (statement.bankCents ?? statement.askedCents ?? 0) - statement.paidCents;

/** Hasta cuándo se paga un corte: la fecha del banco o, si no se ha comparado, la que se supone. */
export const statementDueDate = (statement: {
  captured: { dueDate: string } | null;
  suggestedDueDate: string;
}): string => statement.captured?.dueDate ?? statement.suggestedDueDate;

/** Lo que queda del límite; negativo si se pasó. `null` si no se ha capturado un límite. */
export const availableCredit = (limitCents: number | null, owedCents: number): number | null =>
  limitCents === null ? null : limitCents - owedCents;

/** Por qué ese no puede ser el pago mínimo de un corte, o `null` si puede. */
export function minimumPaymentError(minimumCents: number | null, bankCents: number): string | null {
  if (minimumCents === null || minimumCents <= bankCents) return null;
  return bankCents > 0
    ? `El pago mínimo no puede pasar de lo que pide el banco: ${formatMoney(bankCents)}.`
    : "Si el banco no pide nada, no hay pago mínimo. Quítalo.";
}

/** Lo que falta para cubrir el pago mínimo. `null` si no se capturó o si lo pagado ya lo cubre: entonces no se pide. */
export function minimumPendingCents(statement: {
  minimumCents: number | null;
  paidCents: number;
}): number | null {
  const pendingCents = (statement.minimumCents ?? 0) - statement.paidCents;
  return pendingCents > 0 ? pendingCents : null;
}

/** Cuántos días antes del corte se busca una compra que el banco pudo dejar para el siguiente. */
export const NEAR_STATEMENT_DAYS = 7;

/** Con 20 candidatas hay a lo más un millón de combinaciones: se prueban todas al instante. */
const MAX_COMBINED = 20;

/**
 * Las compras que suman exactamente `excessCents`: las menos posibles y, a igualdad, las más recientes. Vacío
 * si ninguna combinación da la cifra. Las del mismo día se quedan en el orden en que llegan.
 */
export function suggestPurchases(
  purchases: readonly { id: string; date: string; cents: number }[],
  excessCents: number,
): string[] {
  const candidates = purchases
    .filter(({ cents }) => cents > 0 && cents <= excessCents)
    .toSorted((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_COMBINED);

  /** Prueba en orden, así que lo primero que encuentra es lo más reciente. */
  function pick(size: number, target: number, from: number): string[] | undefined {
    if (size === 0) return target === 0 ? [] : undefined;
    for (let i = from; i <= candidates.length - size; i++) {
      const candidate = candidates[i];
      if (!candidate || candidate.cents > target) continue;
      const rest = pick(size - 1, target - candidate.cents, i + 1);
      if (rest) return [candidate.id, ...rest];
    }
    return undefined;
  }
  for (let size = 1; size <= candidates.length; size++) {
    const found = pick(size, excessCents, 0);
    if (found) return found;
  }
  return [];
}
