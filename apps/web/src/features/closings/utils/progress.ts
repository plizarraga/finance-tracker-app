import type { Account, ClosingAccount } from "contract";

type Row = Pick<ClosingAccount, "accountId" | "differenceCents">;

/** Cuadra ahora. No basta con que haya cuadrado antes: un cambio posterior la vuelve a descuadrar. */
export const isReconciled = ({ differenceCents }: Pick<Row, "differenceCents">): boolean =>
  differenceCents === 0;

/** La siguiente que falta, a partir de `currentId` y dando la vuelta. */
export function nextToReconcile<T extends Row>(accounts: T[], currentId?: string): T | undefined {
  const start = accounts.findIndex(({ accountId }) => accountId === currentId) + 1;
  return [...accounts.slice(start), ...accounts.slice(0, start)].find(
    (account) => !isReconciled(account) && account.accountId !== currentId,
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
