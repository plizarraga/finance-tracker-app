import { addDays } from "contract";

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

/** «Hoy», «Ayer», «Mañana», «22 dic»: con el año solo si no es el de `today`. */
export function briefDate(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  if (date === addDays(today, 1)) return "Mañana";
  const day = shortDate(date);
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${date.slice(0, 4)}`;
}

/** «hoy», «ayer», «mañana» o «el 22 dic», para seguir una frase. */
export function onDay(date: string, today: string): string {
  const day = briefDate(date, today);
  return /^\d/.test(day) ? `el ${day}` : day.toLowerCase();
}

/** Días de calendario entre dos días `YYYY-MM-DD`. */
export const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000;
