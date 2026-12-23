import type { Template } from "contract";
import { fullDate } from "@/shared/utils/dates";

type Schedule = Pick<Template, "repeatMonths" | "nextDate" | "anchorDay">;

/** «Cada mes, el 22», «Cada 6 meses, el 3 de abril», «Cada año, el 14 de marzo». */
export function repeatLabel({ repeatMonths, nextDate, anchorDay }: Schedule): string | undefined {
  if (!repeatMonths || !nextDate) return undefined;
  // Cada mes solo cambia el mes: el día es el elegido, aunque el siguiente no lo tenga.
  if (repeatMonths === 1) return `Cada mes, el ${anchorDay ?? Number(nextDate.slice(8))}`;
  return `${everyMonths(repeatMonths)}, el ${fullDate(nextDate, nextDate)}`;
}

/** «Cada mes», «Cada 6 meses», «Cada 2 años». */
export function everyMonths(months: number): string {
  if (months === 1) return "Cada mes";
  if (months === 12) return "Cada año";
  return months % 12 === 0 ? `Cada ${months / 12} años` : `Cada ${months} meses`;
}

/** La fecha que toca registrar, si ya llegó. */
export const dueDateOf = ({ nextDate }: Pick<Template, "nextDate">, today: string) =>
  nextDate !== null && nextDate <= today ? nextDate : undefined;

/** «Toca hoy» o «Tocaba el 20 de diciembre». Nada si todavía no toca. */
export function dueLabel(template: Pick<Template, "nextDate">, today: string): string | undefined {
  const dueDate = dueDateOf(template, today);
  if (!dueDate) return undefined;
  return dueDate === today ? "Toca hoy" : `Tocaba el ${fullDate(dueDate, today)}`;
}
