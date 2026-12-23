import { monthEnd } from "./closings.ts";

/** Cuántos meses completos entran, cuando mucho, en un promedio. */
const AVERAGE_MONTHS = 12;

/** Cuentan los meses desde el año 0: así se restan dos meses sin pasar por fechas. */
const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;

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
 * El promedio de gasto con el que se compara `month`. `spending` trae todos los meses con gastos, no solo la ventana:
 * el primero dice desde cuándo contar, y de ahí en adelante un mes sin gastos vale cero. `null` si no hay meses antes.
 */
export function averageBefore(
  month: string,
  spending: { month: string; cents: number }[],
): MonthlyAverage | null {
  const earlier = spending.filter((spent) => spent.month < month);
  if (earlier.length === 0) return null;
  const number = monthNumber(month);
  const first = Math.min(...earlier.map((spent) => monthNumber(spent.month)));
  const months = Math.min(AVERAGE_MONTHS, number - first);
  const cents = earlier
    .filter((spent) => monthNumber(spent.month) >= number - AVERAGE_MONTHS)
    .reduce((sum, spent) => sum + spent.cents, 0);
  return { cents: perMonth(cents, months), months };
}
