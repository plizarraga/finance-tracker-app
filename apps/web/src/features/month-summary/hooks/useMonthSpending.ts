import { useQuery } from "@tanstack/react-query";
import { averageBefore, averageWindow } from "contract";
import { movementTotalsQuery } from "@/features/movements/api/movements.queries";
import { useNames } from "@/features/movements/api/useNames";
import { daysOf } from "@/features/movements/utils/history";
import { combineQueries } from "@/shared/utils/combine-queries";
import { spendingOf, sumOf } from "../utils/spending.ts";

/** Las sumas de un mes y su promedio. Son tres consultas chicas a la vez; la de todos los meses sirve para cualquiera. */
export function useMonthSpending(month: string) {
  const totals = useQuery(movementTotalsQuery(daysOf(month), "category"));
  const everyMonth = useQuery(movementTotalsQuery({ type: "expense" }, "month"));
  const earlier = useQuery(
    movementTotalsQuery({ type: "expense", ...averageWindow(month) }, "category"),
  );
  const { names, queries } = useNames();
  const status = combineQueries([totals, everyMonth, earlier, ...queries]);

  if (!totals.data || !everyMonth.data || !earlier.data || !names) return { ...status, data: null };
  const average = averageBefore(
    month,
    everyMonth.data.map(({ key, cents }) => ({ month: key ?? "", cents })),
  );
  const expense = sumOf(totals.data, "expense");
  const income = sumOf(totals.data, "income");
  const adjustments = sumOf(totals.data, "adjustment");
  const before = average ? { totals: earlier.data, months: average.months } : undefined;
  return {
    ...status,
    data: {
      average,
      spentCents: expense.cents,
      incomeCents: income.cents,
      adjustments,
      categories: spendingOf(totals.data, before, names),
      isEmpty: expense.count + income.count + adjustments.count === 0,
    },
  };
}
