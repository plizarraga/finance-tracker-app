import type { D1Database } from "@cloudflare/workers-types";
import { laterMonthClosed, monthClosed } from "./closing-errors.ts";

/*
 * Cerrar un mes cierra también todo lo anterior. La condición va dentro de cada escritura que mueve un saldo;
 * `closedMonthRejection` averigua después si fue la que la frenó.
 */

/** Condición: ningún mes cerrado alcanza `date`, una expresión SQL. `?1` es el usuario. */
export const monthIsOpen = (date: string) =>
  `NOT EXISTS (SELECT 1 FROM month_closings mc
     WHERE mc.user_id = ?1 AND mc.month >= substr(${date}, 1, 7) AND mc.closed_at IS NOT NULL)`;

export const findLastClosedMonth = (db: D1Database, userId: string): Promise<string | null> =>
  db
    .prepare(
      `SELECT month FROM month_closings WHERE user_id = ?1 AND closed_at IS NOT NULL
       ORDER BY month DESC LIMIT 1`,
    )
    .bind(userId)
    .first<string>("month");

export async function closedMonthRejection(
  db: D1Database,
  userId: string,
  ...dates: string[]
): Promise<Error | undefined> {
  const month = await findLastClosedMonth(db, userId);
  return month && dates.some((date) => date.slice(0, 7) <= month) ? monthClosed(month) : undefined;
}

/** Hay un mes cerrado después de `month`, así que este no se puede cerrar ni reabrir. */
export async function laterMonthRejection(
  db: D1Database,
  userId: string,
  month: string,
): Promise<Error | undefined> {
  const lastClosed = await findLastClosedMonth(db, userId);
  return lastClosed && lastClosed > month ? laterMonthClosed(lastClosed) : undefined;
}
