import type { Account } from "contract";

/** Las cuentas en el orden de la API, con las de crédito al final, y la suma de lo que se ve. */
export function visibleAccounts(all: Account[]): { accounts: Account[]; totalCents: number } {
  // Una archivada con saldo se muestra: si no, el total no cuadraría con las filas.
  const visible = all.filter((account) => !account.archived || account.balanceCents !== 0);
  return {
    accounts: [
      ...visible.filter((account) => account.kind !== "credit"),
      ...visible.filter((account) => account.kind === "credit"),
    ],
    totalCents: visible.reduce((sum, account) => sum + account.balanceCents, 0),
  };
}
