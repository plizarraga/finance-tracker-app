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

/** Los meses de junto. Falta el que cae fuera del histórico o todavía no llega. */
export function monthsBeside(month: string, today: string) {
  const previous = addDays(`${month}-01`, -1).slice(0, 7);
  const next = addDays(monthEnd(month), 1).slice(0, 7);
  return {
    previous: previous >= FIRST_MONTH ? previous : undefined,
    next: next <= today.slice(0, 7) ? next : undefined,
  };
}
