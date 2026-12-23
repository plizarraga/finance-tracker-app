import type { Account, Movement } from "contract";
import { fullDate } from "@/shared/utils/dates";

/** La cuenta del movimiento que empieza más tarde: antes de ese día no se puede tocar. */
export const latestAccount = (
  accounts: readonly Account[],
  ids: readonly (string | null)[],
): Account | undefined =>
  accounts
    .filter(({ id }) => ids.includes(id))
    .toSorted((a, b) => a.openingDate.localeCompare(b.openingDate))
    .at(-1);

/** Por qué no se puede cambiar, o nada si sí se puede. */
export function readOnlyReason(
  { type, date, accountId, toAccountId }: Movement,
  accounts: readonly Account[],
  today: string,
): string | undefined {
  if (type === "adjustment") return "Es un ajuste del saldo de la cuenta: no se cambia desde aquí.";
  const account = latestAccount(accounts, [accountId, toAccountId]);
  if (!account || date >= account.openingDate) return undefined;
  const opening = fullDate(account.openingDate, today);
  return `Es anterior al ${opening}, cuando empieza la cuenta «${account.name}»: ya no se puede cambiar ni borrar.`;
}
