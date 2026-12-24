import type { Account } from "./accounts.schema.ts";
import type { ClosingAccount } from "./closings.schema.ts";
import { addDays, monthName } from "./local-date.ts";
import { nextDueDate } from "./templates.ts";

export const monthEnd = (month: string): string => addDays(nextDueDate(`${month}-01`, 1, 1), -1);

/** El mes que ya terminó más reciente: el 1 de enero, diciembre del año anterior. */
export const lastFinishedMonth = (today: string): string =>
  addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);

/**
 * El último mes terminado, si falta cerrarlo y alguna cuenta ya existía. Uno más viejo no se persigue: cerrar este
 * también lo cierra. `lastClosed` es el cerrado más reciente.
 */
export function monthToClose(
  today: string,
  accounts: Pick<Account, "archived" | "openingDate">[],
  lastClosed: string | null,
): string | null {
  const month = lastFinishedMonth(today);
  const hasHistory = accounts.some(
    ({ archived, openingDate }) => !archived && openingDate <= monthEnd(month),
  );
  return hasHistory && (lastClosed === null || lastClosed < month) ? month : null;
}

/**
 * La cuenta cuadra el día `today`. Coincidir no basta si la respuesta es de otro día y no cuadraba al darla: lo que
 * se registró después pudo mover también el banco. Lo que se corrige el mismo día sí explica la diferencia.
 */
export const isReconciled = (
  {
    differenceCents,
    answeredDate,
    answerReconciled,
  }: Pick<ClosingAccount, "differenceCents" | "answeredDate" | "answerReconciled">,
  today: string,
): boolean =>
  differenceCents === 0 && answeredDate !== null && (answerReconciled || answeredDate >= today);

/** «Diciembre de 2026». */
export const monthLabel = (month: string): string => `${monthName(month)} de ${month.slice(0, 4)}`;

/** «Diciembre», con el año solo si no es el de `today`. */
export const fullMonth = (month: string, today: string): string =>
  month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : monthLabel(month);
