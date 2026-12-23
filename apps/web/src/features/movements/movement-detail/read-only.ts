import type { Account, Movement } from "contract";
import { latestAccount } from "@/features/accounts/latest-account";
import { fullDate } from "@/shared/utils/dates";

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
