import { addDays } from "contract";

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/** «Diciembre», de un día `YYYY-MM-DD` o de un mes `YYYY-MM`. */
export const monthName = (date: string): string => MONTHS[Number(date.slice(5, 7)) - 1] ?? "";

/** «22 dic». */
export const shortDate = (date: string): string =>
  `${Number(date.slice(8))} ${monthName(date).slice(0, 3).toLowerCase()}`;

/** «Hoy», «Domingo 20», «Domingo 20 de septiembre»: solo lo que hace falta para ubicar el día. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  if (date === addDays(today, 1)) return "Mañana";
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const day = `${weekday} ${Number(date.slice(8))}`;
  if (date.slice(0, 7) === today.slice(0, 7)) return day;
  const month = `${day} de ${monthName(date).toLowerCase()}`;
  return date.slice(0, 4) === today.slice(0, 4) ? month : `${month} de ${date.slice(0, 4)}`;
}
