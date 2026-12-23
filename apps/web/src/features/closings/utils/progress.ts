import { type Account, type ClosingAccount, isReconciled } from "contract";

type Check = Parameters<typeof isReconciled>[0];

/**
 * Hay que preguntar cuánto hay hoy: nunca se respondió, o la diferencia no dice qué falta porque pasaron días o
 * porque ya cuadraba y algo cambió.
 */
export function mustAnswer(
  account: Check & Pick<ClosingAccount, "answeredCents">,
  today: string,
): boolean {
  const { answeredCents, answeredDate, answerReconciled } = account;
  if (answeredCents === null || answeredDate === null) return true;
  return !isReconciled(account, today) && (answeredDate < today || answerReconciled);
}

/** La siguiente que falta, a partir de `currentId` y dando la vuelta. */
export function nextToReconcile<T extends Check & Pick<ClosingAccount, "accountId">>(
  accounts: T[],
  today: string,
  currentId?: string,
): T | undefined {
  const start = accounts.findIndex(({ accountId }) => accountId === currentId) + 1;
  return [...accounts.slice(start), ...accounts.slice(0, start)].find(
    (account) => !isReconciled(account, today) && account.accountId !== currentId,
  );
}

/** «Tus 5 cuentas cuadran con el banco y el efectivo.» */
export function closedSummary(kinds: Account["kind"][]): string {
  const places = [
    kinds.some((kind) => kind !== "cash") && "el banco",
    kinds.includes("cash") && "el efectivo",
  ].filter(Boolean);
  const accounts = kinds.length === 1 ? "Tu cuenta cuadra" : `Tus ${kinds.length} cuentas cuadran`;
  return `${accounts} con ${places.join(" y ")}.`;
}
