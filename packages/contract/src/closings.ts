import type { ClosingAccount } from "./closings.schema.ts";
import { addDays } from "./local-date.ts";
import { nextDueDate } from "./templates.ts";

export const monthEnd = (month: string): string => addDays(nextDueDate(`${month}-01`, 1, 1), -1);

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
export function monthLabel(month: string): string {
  const label = new Intl.DateTimeFormat("es-MX", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
