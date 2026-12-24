import { addDays, fullDate, monthName } from "contract";

export { fullDate, monthName };

/** «22 dic». */
export const shortDate = (date: string): string =>
  `${Number(date.slice(8))} ${monthName(date).slice(0, 3).toLowerCase()}`;

/** «Hoy», «Ayer», «Mañana», «22 dic»: con el año solo si no es el de `today`. */
export function briefDate(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  if (date === addDays(today, 1)) return "Mañana";
  const day = shortDate(date);
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${date.slice(0, 4)}`;
}
