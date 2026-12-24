import type { MonthlyAverage } from "./averages.ts";
import { monthName } from "./local-date.ts";
import { formatMoney } from "./money.ts";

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
    return { phrase: soFar, detail: "Aún no hay meses anteriores con gastos para comparar." };
  }
  const detail = averageInWords(average, isCurrent);
  if (isCurrent) return { phrase: soFar, detail };
  return { phrase: `Gastaste ${againstAverage(cents, average)}.`, detail };
}

/** «$298.00 menos que tu promedio», para decir después de lo que se gastó en un mes terminado. */
export function againstAverage(cents: number, average: MonthlyAverage): string {
  const difference = cents - average.cents;
  const amount =
    difference === 0
      ? "lo mismo"
      : `${formatMoney(Math.abs(difference))} ${difference > 0 ? "más" : "menos"}`;
  return `${amount} que tu promedio`;
}

/** De cuánto es el promedio y de cuántos meses sale. */
export function averageInWords({ cents, months }: MonthlyAverage, isCurrent: boolean): string {
  const money = formatMoney(cents);
  if (months === 1) {
    return isCurrent
      ? `El mes anterior, el único para comparar, fueron ${money}.`
      : `Fueron ${money} el mes anterior, el único para comparar.`;
  }
  return isCurrent
    ? `Un mes completo son ${money} en promedio, según los ${months} meses anteriores.`
    : `En promedio fueron ${money} al mes en los ${months} meses anteriores.`;
}
