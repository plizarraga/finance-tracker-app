import { addDays } from "./local-date.ts";
import type { Template } from "./templates.schema.ts";

export const TEMPLATE_TYPES = ["expense", "income", "transfer"] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

export const MAX_REPEAT_MONTHS = 120;

/** La próxima fecha va entre estas dos. El tope deja lejos el año 9999, donde dejan de caber en `YYYY-MM-DD`. */
export const MIN_NEXT_DATE = "2000-01-01";
export const MAX_NEXT_DATE = "2199-12-31";

/**
 * La fecha que sigue a `dueDate`, la que tocaba y no la del registro. Cae en `anchorDay` o, si el mes no lo
 * tiene, en su último día. La API la calcula también en SQL (`template-schedule.ts`); un test las compara.
 */
export function nextDueDate(dueDate: string, repeatMonths: number, anchorDay: number): string {
  const [year = 0, month = 0] = dueDate.split("-").map(Number);
  const monthIndex = month - 1 + repeatMonths;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, monthIndex, Math.min(anchorDay, lastDay)));
  return next.toISOString().slice(0, 10);
}

/** `date` puede venir del día elegido `anchorDay`: es ese o, si el mes no lo tiene, el último. */
export const fallsOnAnchor = (date: string, anchorDay: number): boolean =>
  nextDueDate(date, 0, anchorDay) === date;

/** Hasta cuántos días antes de su fecha se entiende, sin decirlo, que registrar una plantilla es adelantarla. */
export const EARLY_DAYS = 7;

/**
 * La fecha que se da por cumplida al registrar hoy la plantilla: la que ya tocaba o la que está por tocar. Si
 * falta más, ninguna, salvo que la persona diga que es la siguiente (`isForNext`).
 */
export const coveredDate = (
  nextDate: string | null,
  today: string,
  isForNext = false,
): string | undefined =>
  nextDate !== null && (isForNext || nextDate <= addDays(today, EARLY_DAYS)) ? nextDate : undefined;

/**
 * Primero lo que toca hoy o está atrasado, de lo más atrasado a lo más nuevo; luego lo fijado, lo usado más
 * recientemente y el nombre. `today` es el día local de la persona: el servidor no lo sabe.
 */
export function sortTemplates(templates: readonly Template[], today: string): Template[] {
  const dueDate = ({ nextDate }: Template) =>
    nextDate !== null && nextDate <= today ? nextDate : "9999-12-31";
  return templates.toSorted(
    (a, b) =>
      dueDate(a).localeCompare(dueDate(b)) ||
      Number(b.pinned) - Number(a.pinned) ||
      (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
      a.name.localeCompare(b.name, "es"),
  );
}
