import { daysBetween, type Template } from "contract";
import type { MovementContent } from "@/features/movements/api/movement-writes";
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

/** «Es la del 1 de enero», con el año solo si es otro y falta más de medio año. */
export const earlyLabel = (dueDate: string, today: string) =>
  `Es la del ${fullDate(dueDate, daysBetween(today, dueDate) > 180 ? today : dueDate)}`;

/** Lo mismo, de un movimiento que cumple una fecha que aún no llega. */
export const earlyNote = ({ templateDueDate }: MovementContent, today: string) =>
  templateDueDate && templateDueDate > today ? earlyLabel(templateDueDate, today) : undefined;

/** «1 plantilla toca», «3 plantillas tocan». */
export const dueCountLabel = (count: number) =>
  count === 1 ? "1 plantilla toca" : `${count} plantillas tocan`;
