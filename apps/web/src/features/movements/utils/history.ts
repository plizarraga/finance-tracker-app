import { addDays, monthEnd } from "contract";

/** El histórico empieza en enero de este año. */
export const FIRST_YEAR = 2024;

const FIRST_MONTH = `${FIRST_YEAR}-01`;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** El mes escrito en la dirección. Uno que no se entiende, futuro o de antes del histórico es el actual. */
export function readMonth(text: string | null, today: string): string {
  const current = today.slice(0, 7);
  return text && MONTH.test(text) && text >= FIRST_MONTH && text <= current ? text : current;
}

/** El primer y el último día de un mes. */
export const daysOf = (month: string) => ({ from: `${month}-01`, to: monthEnd(month) });

export const yearOf = (month: string): number => Number(month.slice(0, 4));

/** Los doce meses de un año. Los que todavía no llegan también van, marcados. */
export const monthsIn = (year: number, today: string) =>
  Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    return { month, isFuture: month > today.slice(0, 7) };
  });

/** Los años de junto. Falta el que cae fuera del histórico o todavía no llega. */
export const yearsBeside = (year: number, today: string) => ({
  previous: year > FIRST_YEAR ? year - 1 : undefined,
  next: year < yearOf(today) ? year + 1 : undefined,
});

/** Los meses de junto. Falta el que cae fuera del histórico o todavía no llega. */
export function monthsBeside(month: string, today: string) {
  const previous = addDays(`${month}-01`, -1).slice(0, 7);
  const next = addDays(monthEnd(month), 1).slice(0, 7);
  return {
    previous: previous >= FIRST_MONTH ? previous : undefined,
    next: next <= today.slice(0, 7) ? next : undefined,
  };
}
