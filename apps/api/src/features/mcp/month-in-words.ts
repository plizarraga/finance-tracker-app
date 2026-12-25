import {
  againstAverage,
  averageInWords,
  formatMoney,
  fullDate,
  fullMonth,
  type MonthlyAverage,
} from "contract";
import type { readMonthSummary } from "./month-summary.ts";
import { inList } from "./views.ts";

type MonthSummary = Awaited<ReturnType<typeof readMonthSummary>>;

/** Cuántas categorías se nombran, de las que más gastaron y de las que faltan. Las demás que faltan solo se cuentan. */
const NAMED = 3;

/** La frase de un mes, en el orden de la pantalla Mes. */
export function monthInWords(facts: MonthSummary, month: string, today: string): string {
  const { incomeCents, expenseCents, incomeCount, expenseCount } = facts;
  const { incomeAverage, expenseAverage } = facts;
  const name = fullMonth(month, today);
  const isCurrent = month === today.slice(0, 7);
  const isFuture = month > today.slice(0, 7);
  const isEmpty = incomeCount + expenseCount === 0;
  const spent = isFuture
    ? `Gastos: ${formatMoney(expenseCents)}.`
    : spentInWords(expenseCents, expenseAverage, name.toLowerCase(), isCurrent);
  // Como el gasto, el ingreso de un mes que no termina no se compara.
  const comparedIncome = isCurrent ? null : (incomeAverage?.cents ?? null);
  const figures = [
    spent,
    `Ingresos: ${withAverage(incomeCents, comparedIncome)}.`,
    `Balance${isCurrent ? " hasta hoy" : ""}: ${formatMoney(incomeCents - expenseCents)}.`,
    topInWords(facts.expenseCategories),
  ];
  return [
    isFuture && `${name} aún no empieza.`,
    ...(isEmpty ? [!isFuture && `Sin gastos ni ingresos en ${name.toLowerCase()}.`] : figures),
    missingInWords(facts.missing, name.toLowerCase(), isCurrent, today),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Un mes que no termina no se compara: solo se dice cuánto es uno completo. */
function spentInWords(
  cents: number,
  average: MonthlyAverage | null,
  name: string,
  isCurrent: boolean,
) {
  const spent = `En ${name} ${isCurrent ? "llevas gastado" : "gastaste"} ${formatMoney(cents)}`;
  if (!average) return `${spent}.`;
  if (isCurrent) return `${spent}. ${averageInWords(average, isCurrent)}`;
  const compared = `${spent}, ${againstAverage(cents, average)}.`;
  // Con un solo mes, «promedio» no basta para saber con qué se compara.
  return average.months === 1 ? `${compared} ${averageInWords(average, isCurrent)}` : compared;
}

/** Un monto y, si hay con qué compararlo, su promedio. */
const withAverage = (cents: number, averageCents: number | null) =>
  averageCents === null
    ? formatMoney(cents)
    : `${formatMoney(cents)} (promedio: ${formatMoney(averageCents)})`;

function topInWords(categories: MonthSummary["expenseCategories"]) {
  if (categories.length === 0) return "";
  const named = categories
    .slice(0, NAMED)
    .map(({ name, cents, averageCents }) => `«${name}» ${withAverage(cents, averageCents)}`);
  return `En lo que más gastaste: ${inList.format(named)}.`;
}

/** «Aún no aparece» mientras el mes no termina: aún puede llegar, y no se busca otra explicación. */
function missingInWords(
  missing: MonthSummary["missing"],
  month: string,
  isCurrent: boolean,
  today: string,
) {
  if (missing.length === 0) return "";
  const named = missing.slice(0, NAMED).map(({ name, lastDate, lastCents, mayBeEarly }) => {
    const early = mayBeEarly && !isCurrent ? `; puede ser el de ${month}, adelantado` : "";
    return `«${name}» (último gasto: ${formatMoney(lastCents)} el ${fullDate(lastDate, today)}${early})`;
  });
  const rest = missing.length - named.length;
  const list = inList.format(rest > 0 ? [...named, `${rest} más`] : named);
  const what =
    missing.length === 1
      ? "aparece 1 categoría habitual"
      : `aparecen ${missing.length} categorías habituales`;
  return `${isCurrent ? "Aún no" : "No"} ${what}: ${list}.`;
}
