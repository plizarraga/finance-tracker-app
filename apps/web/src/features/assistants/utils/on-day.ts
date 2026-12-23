import { briefDate } from "@/shared/utils/dates";

/** «hoy», «ayer», «mañana» o «el 22 dic», para seguir una frase. */
export function onDay(date: string, today: string): string {
  const day = briefDate(date, today);
  return /^\d/.test(day) ? `el ${day}` : day.toLowerCase();
}
