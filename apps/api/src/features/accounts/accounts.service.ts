import type { D1Database } from "@cloudflare/workers-types";
import type { Account, AccountChange, NewAccount } from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import { accountNameTaken, accountNotFound, openingDateHasMovements } from "./account-errors.ts";
import { insertAccount, updateAccountArchived, updateAccount } from "./accounts.repository.ts";

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createAccount(
  db: D1Database,
  userId: string,
  input: NewAccount,
): Promise<{ created: boolean; account: Account }> {
  const { id = crypto.randomUUID(), ...content } = input;
  const { written, current } = await insertAccount(db, userId, id, content);
  if (!current) throw accountNameTaken();
  const same = Object.entries(content).every(
    ([key, value]) => current[key as keyof Account] === value,
  );
  if (!written && !same) throw idAlreadyUsed();
  return { created: written, account: current };
}

export async function editAccount(
  db: D1Database,
  userId: string,
  id: string,
  change: AccountChange,
): Promise<Account> {
  const { written, current, openingBlocked } = await updateAccount(db, userId, id, change);
  if (!current) throw accountNotFound();
  if (!written) {
    throw change.openingDate && openingBlocked
      ? openingDateHasMovements(current, change.openingDate)
      : accountNameTaken();
  }
  return current;
}

export async function setAccountArchived(
  db: D1Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<Account> {
  const account = await updateAccountArchived(db, userId, id, archived);
  if (!account) throw accountNotFound();
  return account;
}
