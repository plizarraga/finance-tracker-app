import type { D1Database } from "@cloudflare/workers-types";
import {
  averageBefore,
  averageWindow,
  daysBetween,
  isHabitual,
  monthEnd,
  type MonthlyAverage,
  type MovementTotal,
  perMonth,
  toPesos,
} from "contract";
import { findLastClosedMonth } from "../closings/closed-months.ts";
import {
  findLargestMovements,
  findSpendingHabits,
  type SpendingHabit,
  sumMovements,
} from "../movements/movements.repository.ts";
import { type Catalog, nameIn, readCatalog, viewMovement } from "./views.ts";

/** Cuántos gastos, ingresos y categorías que faltan se listan, cuando mucho. */
export const LISTED = 5;

/**
 * Un gasto habitual en los últimos días del mes anterior puede ser el del mes, adelantado. Son tres porque alcanzan
 * para el último día hábil cuando el mes termina en fin de semana.
 */
export const MONTH_END_DAYS = 3;

const mayBeEarly = (lastDate: string, month: string) =>
  daysBetween(lastDate, `${month}-01`) <= MONTH_END_DAYS;

/** Los tipos que tienen categoría y se comparan con su promedio. */
type Compared = "expense" | "income";

const centsOf = (totals: MovementTotal[]) => totals.reduce((sum, { cents }) => sum + cents, 0);
const countOf = (totals: MovementTotal[]) => totals.reduce((sum, { count }) => sum + count, 0);

const viewAverage = (average: MonthlyAverage | null) =>
  average && { amount: toPesos(average.cents), months: average.months };

const byAmount = (totals: MovementTotal[]) => totals.toSorted((a, b) => b.cents - a.cents);

/** Lo que se le va o entra a una categoría en un mes de los anteriores. `null` si no los hay. */
const averageOfCategory = (
  earlier: MovementTotal[],
  categoryId: string | null,
  average: MonthlyAverage | null,
) => average && perMonth(earlier.find(({ key }) => key === categoryId)?.cents ?? 0, average.months);

/** Cada categoría con lo que se le va o entra en un mes de los anteriores, de mayor a menor. */
function viewCategories(
  { categories }: Catalog,
  totals: MovementTotal[],
  earlier: MovementTotal[],
  average: MonthlyAverage | null,
) {
  return byAmount(totals).map(({ key, cents, count }) => {
    const averageCents = averageOfCategory(earlier, key, average);
    return {
      category_id: key,
      category: nameIn(categories, key),
      amount: toPesos(cents),
      count,
      monthly_average: averageCents === null ? null : toPesos(averageCents),
    };
  });
}

const viewMissing = (
  { categories }: Catalog,
  { categoryId, cents, lastDate, lastCents }: SpendingHabit,
  average: MonthlyAverage | null,
) => ({
  category_id: categoryId,
  category: nameIn(categories, categoryId),
  archived: categories.some(({ id, archived }) => id === categoryId && archived),
  monthly_average: average && toPesos(perMonth(cents, average.months)),
  last_expense: { date: lastDate, amount: toPesos(lastCents) },
});

/**
 * Los hechos de un mes y con qué se comparan. El promedio sigue la misma regla que la pantalla Mes. Un mes que no
 * empieza (`started`) no se compara: sus meses anteriores todavía no están completos.
 */
export async function readMonthSummary(
  db: D1Database,
  userId: string,
  { month, started }: { month: string; started: boolean },
) {
  const days = { from: `${month}-01`, to: monthEnd(month) };
  const window = averageWindow(month);
  // Los meses se leen desde el primero, no solo la ventana: él dice entre cuántos se reparte.
  const byMonth = (type: Compared) =>
    sumMovements(db, userId, { type, to: window.to, groupBy: "month" });
  const largest = (type: Compared) =>
    findLargestMovements(db, userId, { type, ...days, limit: LISTED });
  const [
    totals,
    earlier,
    expenseMonths,
    incomeMonths,
    habits,
    largestExpenses,
    largestIncome,
    catalog,
    lastClosed,
  ] = await Promise.all([
    sumMovements(db, userId, { ...days, groupBy: "category" }),
    sumMovements(db, userId, { ...window, groupBy: "category" }),
    byMonth("expense"),
    byMonth("income"),
    findSpendingHabits(db, userId, window),
    largest("expense"),
    largest("income"),
    readCatalog(db, userId),
    findLastClosedMonth(db, userId),
  ]);

  const ofType = (list: MovementTotal[], type: MovementTotal["type"]) =>
    list.filter((total) => total.type === type);
  const averageOf = (months: MovementTotal[]) =>
    started
      ? averageBefore(
          month,
          months.map(({ key, cents }) => ({ month: key ?? "", cents })),
        )
      : null;
  const average = { expense: averageOf(expenseMonths), income: averageOf(incomeMonths) };
  const categoriesOf = (type: Compared) =>
    viewCategories(catalog, ofType(totals, type), ofType(earlier, type), average[type]);
  const spent = new Set(ofType(totals, "expense").map(({ key }) => key));
  const missing = habits
    .filter(({ months, categoryId }) => started && isHabitual(months) && !spent.has(categoryId))
    .toSorted((a, b) => b.cents - a.cents);

  return {
    incomeCents: centsOf(ofType(totals, "income")),
    expenseCents: centsOf(ofType(totals, "expense")),
    incomeCount: countOf(ofType(totals, "income")),
    expenseCount: countOf(ofType(totals, "expense")),
    adjustmentCents: centsOf(ofType(totals, "adjustment")),
    closed: lastClosed !== null && month <= lastClosed,
    incomeAverage: average.income,
    expenseAverage: average.expense,
    /** De mayor a menor, con lo que se va en cada una al mes. */
    expenseCategories: byAmount(ofType(totals, "expense")).map(({ key, cents }) => ({
      name: nameIn(catalog.categories, key),
      cents,
      averageCents: averageOfCategory(ofType(earlier, "expense"), key, average.expense),
    })),
    /** Todas, aunque solo se listen las primeras. */
    missing: missing.map(({ categoryId, lastDate, lastCents }) => ({
      name: nameIn(catalog.categories, categoryId),
      lastDate,
      lastCents,
      mayBeEarly: mayBeEarly(lastDate, month),
    })),
    comparison: {
      monthly_averages: {
        expenses: viewAverage(average.expense),
        income: viewAverage(average.income),
      },
      expenses_by_category: categoriesOf("expense"),
      income_by_category: categoriesOf("income"),
      largest_expenses: largestExpenses.map((m) => viewMovement(catalog, m.id, m)),
      largest_income: largestIncome.map((m) => viewMovement(catalog, m.id, m)),
      missing_habitual_categories: missing
        .slice(0, LISTED)
        .map((habit) => viewMissing(catalog, habit, average.expense)),
    },
  };
}
