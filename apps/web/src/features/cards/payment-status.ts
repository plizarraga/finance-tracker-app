import { type CardStatement, daysBetween } from "contract";
import type { StatusTone } from "@/shared/components/StatusLine";
import { statementStatus } from "./statement-status.ts";

export type PaymentStatus = { tone: StatusTone; text: string };

/** La fecha límite del banco o, si no se ha capturado, la que se supone. */
export const dueDateOf = ({ captured, suggestedDueDate }: CardStatement): string =>
  captured?.dueDate ?? suggestedDueDate;

/** Cuánto falta para la fecha límite, o cuánto hace que pasó. */
export function dueStatus(dueDate: string, today: string): PaymentStatus {
  const days = daysBetween(today, dueDate);
  if (days === 0) return { tone: "warning", text: "Último día" };
  if (days > 0)
    return { tone: "primary", text: days === 1 ? "Falta 1 día" : `Faltan ${days} días` };
  return { tone: "destructive", text: days === -1 ? "Pasó 1 día" : `Pasaron ${-days} días` };
}

/** En qué va el pago del corte, o nada si no hay qué pagar. */
export function paymentStatus(statement: CardStatement, today: string): PaymentStatus | null {
  if (statement.remainingCents > 0) return dueStatus(dueDateOf(statement), today);
  const { captured } = statement;
  if (!captured || statementStatus(statement).kind === "nothingDue" || captured.bankCents <= 0) {
    return null;
  }
  return { tone: "income", text: "Pagada" };
}
