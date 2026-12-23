import { type MovementTotal, type MovementType, MOVEMENT_TYPE_LABELS } from "contract";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";

/** El total grande es del primero de estos que tenga movimientos. */
const PRIORITY: MovementType[] = ["expense", "income", "transfer", "adjustment"];

/** «1 gasto», «2 ingresos». */
const countOf = ({ type, count }: MovementTotal) =>
  `${count} ${MOVEMENT_TYPE_LABELS[type].toLowerCase()}${count === 1 ? "" : "s"}`;

export type Summary = {
  type: MovementType;
  cents: number;
  phrase: string;
  /** Los demás tipos, cada uno con su suma: nunca se mezclan. */
  others: string | undefined;
};

/** `period` es lo que sigue a «en»: «diciembre» o «2026». */
export function summarize(totals: MovementTotal[], period: string): Summary | undefined {
  const [main, ...rest] = totals.toSorted(
    (a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type),
  );
  if (!main) return undefined;
  const average = main.count > 1 ? `, ${formatMoney(main.averageCents)} en promedio` : "";
  const others = rest.map((total) => `${countOf(total)} por ${formatMoney(total.cents)}`);
  return {
    type: main.type,
    cents: main.cents,
    phrase: `${countOf(main)} en ${period}${average}`,
    others: others.length ? `También hay ${joinWithAnd(others)}` : undefined,
  };
}

const joinWithAnd = (parts: string[]) =>
  [parts.slice(0, -1).join(", "), parts.at(-1)].filter(Boolean).join(" y ");

export type MonthTotal = { month: string; name: string; count: string; cents: number };

/** Los meses con movimientos de `type`, del más nuevo al más viejo. */
export const monthsOf = (totals: MovementTotal[], type: MovementType): MonthTotal[] =>
  totals
    .flatMap((total) =>
      total.key && total.type === type
        ? [
            {
              month: total.key,
              name: monthName(total.key),
              count: countOf(total),
              cents: total.cents,
            },
          ]
        : [],
    )
    .toSorted((a, b) => (a.month < b.month ? 1 : -1));
