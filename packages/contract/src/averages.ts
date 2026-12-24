import { monthEnd } from "./closings.ts";

/** Cuántos meses completos entran, cuando mucho, en un promedio. */
export const AVERAGE_MONTHS = 12;

/** En cuántos de esos meses debe haber gasto para que una categoría sea habitual. */
export const HABITUAL_MONTHS = 9;

/** `months` son los meses con gasto en la ventana de `averageWindow`. */
export const isHabitual = (months: number): boolean => months >= HABITUAL_MONTHS;

/** Cuentan los meses desde el año 0: así se restan dos meses sin pasar por fechas. */
export const monthNumber = (month: string) =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;

const monthAt = (number: number) =>
  `${Math.floor(number / 12)}-${String((number % 12) + 1).padStart(2, "0")}`;

/** Los días con los que se compara `month`: los doce meses completos anteriores. */
export function averageWindow(month: string): { from: string; to: string } {
  const number = monthNumber(month);
  return {
    from: `${monthAt(number - AVERAGE_MONTHS)}-01`,
    to: monthEnd(monthAt(number - 1)),
  };
}

/** Lo que toca por mes, en centavos enteros. */
export const perMonth = (cents: number, months: number): number => Math.round(cents / months);

/** Un promedio y entre cuántos meses se repartió. */
export type MonthlyAverage = { cents: number; months: number };

/**
 * El promedio con el que se compara `month`, de gastos o de ingresos: cada uno por separado. `totals` trae todos los
 * meses que tienen, no solo la ventana: el primero dice desde cuándo contar, y de ahí en adelante un mes sin ellos
 * vale cero. `null` si no hay meses antes.
 */
export function averageBefore(
  month: string,
  totals: { month: string; cents: number }[],
): MonthlyAverage | null {
  const earlier = totals.filter((total) => total.month < month);
  if (earlier.length === 0) return null;
  const number = monthNumber(month);
  const first = Math.min(...earlier.map((total) => monthNumber(total.month)));
  const months = Math.min(AVERAGE_MONTHS, number - first);
  const cents = earlier
    .filter((total) => monthNumber(total.month) >= number - AVERAGE_MONTHS)
    .reduce((sum, { cents }) => sum + cents, 0);
  return { cents: perMonth(cents, months), months };
}
