import type { Movement } from "contract";

export type Day = { date: string; movements: Movement[] };

/** La lista ya viene ordenada por fecha: basta con cortar donde cambia el día. */
export function groupByDay(movements: Movement[]): Day[] {
  const days: Day[] = [];
  for (const movement of movements) {
    const last = days.at(-1);
    if (last?.date === movement.date) last.movements.push(movement);
    else days.push({ date: movement.date, movements: [movement] });
  }
  return days;
}
