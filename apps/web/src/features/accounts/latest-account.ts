import type { Account } from "contract";

/** De esas cuentas, la que empieza más tarde: antes de ese día ninguna de las dos acepta movimientos. */
export const latestAccount = (
  accounts: readonly Account[],
  ids: readonly (string | null)[],
): Account | undefined =>
  accounts
    .filter(({ id }) => ids.includes(id))
    .toSorted((a, b) => a.openingDate.localeCompare(b.openingDate))
    .at(-1);
