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

/** «20 de diciembre», con el año solo si no es el de `today`. */
export function fullDate(date: string, today: string): string {
  const day = `${Number(date.slice(8))} de ${monthName(date).toLowerCase()}`;
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day} de ${date.slice(0, 4)}`;
}

/** «Hoy», «Ayer», «22 dic»: con el año solo si no es el de `today`. */
export function briefDate(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  const day = shortDate(date);
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${date.slice(0, 4)}`;
}

/** «Hoy», «Domingo 20», «Domingo 20 de septiembre»: solo lo que hace falta para ubicar el día. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  if (date === addDays(today, 1)) return "Mañana";
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const isThisMonth = date.slice(0, 7) === today.slice(0, 7);
  return `${weekday} ${isThisMonth ? Number(date.slice(8)) : fullDate(date, today)}`;
}
