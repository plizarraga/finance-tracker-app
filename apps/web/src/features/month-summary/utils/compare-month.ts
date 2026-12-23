import type { MonthlyAverage } from "contract";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";

type Month = { month: string; today: string; cents: number; average: MonthlyAverage | null };

/** Lo que se lee bajo la cifra. Un mes que no termina no se compara: solo se dice cuánto es uno completo. */
export function compareMonth({ month, today, cents, average }: Month): {
  phrase: string;
  detail: string;
} {
  const name = monthName(month).toLowerCase();
  const isCurrent = month === today.slice(0, 7);
  const soFar = `Es lo que ${isCurrent ? "llevas gastado" : "gastaste"} en ${name}.`;
  if (!average) {
    return { phrase: soFar, detail: "Todavía no hay meses anteriores con gastos para comparar." };
  }
  const money = formatMoney(average.cents);
  const isOnly = average.months === 1;
  if (isCurrent) {
    const detail = isOnly
      ? `El mes anterior, el único para comparar, fueron ${money}.`
      : `Un mes completo son ${money} en promedio, según los ${average.months} meses anteriores.`;
    return { phrase: soFar, detail };
  }
  return {
    phrase: `Gastaste ${differenceOf(cents - average.cents)} que tu promedio.`,
    detail: isOnly
      ? `Fueron ${money} el mes anterior, el único para comparar.`
      : `En promedio fueron ${money} al mes en los ${average.months} meses anteriores.`,
  };
}

function differenceOf(cents: number) {
  if (cents === 0) return "lo mismo";
  return `${formatMoney(Math.abs(cents))} ${cents > 0 ? "más" : "menos"}`;
}
