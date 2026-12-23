import { type MovementTotal, type MovementType, perMonth } from "contract";
import type { Names } from "@/features/movements/utils/describe-movement";

/** Lo que suma un tipo, y en cuántos movimientos. */
export const sumOf = (totals: MovementTotal[], type: MovementType) =>
  totals
    .filter((total) => total.type === type)
    .reduce((sum, { cents, count }) => ({ cents: sum.cents + cents, count: sum.count + count }), {
      cents: 0,
      count: 0,
    });

export type CategorySpending = {
  id: string;
  name: string;
  cents: number;
  /** Lo que se gasta en un mes de los anteriores. Sin meses anteriores no hay. */
  average: number | undefined;
  /** El largo de su barra y dónde va la marca del promedio, de 0 a 1. */
  share: number;
  averageShare: number | undefined;
};

/** Lo gastado en los meses anteriores, y entre cuántos se reparte. */
type Before = { totals: MovementTotal[]; months: number };

/** Los gastos del mes por categoría, del mayor al menor. */
export function spendingOf(
  totals: MovementTotal[],
  before: Before | undefined,
  names: Names,
): CategorySpending[] {
  const earlier = new Map(before?.totals.map(({ key, cents }) => [key, cents]));
  const rows = totals.flatMap(({ type, key, cents }) =>
    type === "expense" && key
      ? [
          {
            id: key,
            name: names.get(key) ?? "",
            cents,
            average: before && perMonth(earlier.get(key) ?? 0, before.months),
          },
        ]
      : [],
  );
  const longest = Math.max(...rows.flatMap(({ cents, average = 0 }) => [cents, average]));
  return rows
    .toSorted((a, b) => b.cents - a.cents || a.name.localeCompare(b.name, "es"))
    .map((row) => ({
      ...row,
      share: row.cents / longest,
      averageShare: row.average === undefined ? undefined : row.average / longest,
    }));
}
