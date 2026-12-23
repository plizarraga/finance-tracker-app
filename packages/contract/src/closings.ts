import { addDays } from "./local-date.ts";
import { nextDueDate } from "./templates.ts";

export const monthEnd = (month: string): string => addDays(nextDueDate(`${month}-01`, 1, 1), -1);

/** «Diciembre de 2026». */
export function monthLabel(month: string): string {
  const label = new Intl.DateTimeFormat("es-MX", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
