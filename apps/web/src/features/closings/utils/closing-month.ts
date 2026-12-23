import { type Account, addDays, type Closing, lastFinishedMonth, monthToClose } from "contract";

type ClosingMonth = Pick<Closing, "month" | "closedAt">;

/** El mes antes de otro: el de «2027-01» es «2026-12». */
export const previousMonth = (month: string): string => addDays(`${month}-01`, -1).slice(0, 7);

/** Un mes escrito en la dirección: solo se cierra uno que ya terminó. */
export const isClosable = (month: string, today: string): boolean =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= lastFinishedMonth(today);

/** Los meses llegan del más reciente al más viejo. */
export const lastClosedMonth = (closings: ClosingMonth[]): string | undefined =>
  closings.find(({ closedAt }) => closedAt !== null)?.month;

/** El mes que falta cerrar, y si ya se empezó a cuadrar. */
export function closingInvite(
  today: string,
  closings: ClosingMonth[],
  accounts: Pick<Account, "archived" | "openingDate">[],
): { month: string; isStarted: boolean } | undefined {
  const month = monthToClose(today, accounts, lastClosedMonth(closings) ?? null);
  return month ? { month, isStarted: closings.some((one) => one.month === month) } : undefined;
}
