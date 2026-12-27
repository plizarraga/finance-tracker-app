import type { ListedAccount } from "contract";

type VisibleAccounts = { money: ListedAccount[]; cards: ListedAccount[]; totalCents: number };

/** Las cuentas en el orden de la API, con las de crédito aparte, y la suma de lo que se ve. */
export function visibleAccounts(all: ListedAccount[]): VisibleAccounts {
  // Una archivada con saldo se muestra: si no, el total no cuadraría con las filas.
  const visible = all.filter((account) => !account.archived || account.balanceCents !== 0);
  return {
    money: visible.filter((account) => account.kind !== "credit"),
    cards: visible.filter((account) => account.kind === "credit"),
    totalCents: visible.reduce((sum, account) => sum + account.balanceCents, 0),
  };
}
