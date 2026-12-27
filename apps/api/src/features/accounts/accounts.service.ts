import type { D1Database } from "@cloudflare/workers-types";
import type { Account, AccountChange, ListedAccount, NewAccount } from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import { statementDayNotCredit } from "../cards/card-errors.ts";
import { getCardOverviews } from "../cards/cards.service.ts";
import { closedMonthRejection } from "../closings/closed-months.ts";
import { accountNameTaken, accountNotFound, openingDateHasMovements } from "./account-errors.ts";
import {
  findAccounts,
  insertAccount,
  updateAccountArchived,
  updateAccount,
} from "./accounts.repository.ts";

export async function listAccounts(
  db: D1Database,
  userId: string,
  today: string | undefined,
): Promise<ListedAccount[]> {
  const accounts = await findAccounts(db, userId);
  const hasCards = accounts.some(({ kind }) => kind === "credit");
  const cards = today && hasCards ? await getCardOverviews(db, userId, accounts, today) : undefined;
  return accounts.map((account) => ({ ...account, card: cards?.get(account.id) ?? null }));
}

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createAccount(
  db: D1Database,
  userId: string,
  input: NewAccount,
): Promise<{ created: boolean; account: Account }> {
  const { id = crypto.randomUUID(), ...content } = input;
  if (content.statementDay && content.kind !== "credit") throw statementDayNotCredit();
  const { written, current } = await insertAccount(db, userId, id, content);
  if (!current) {
    throw (await closedMonthRejection(db, userId, content.openingDate)) ?? accountNameTaken();
  }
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
    if (change.openingDate && openingBlocked) {
      throw openingDateHasMovements(current, change.openingDate);
    }
    if (change.statementDay && (change.kind ?? current.kind) !== "credit") {
      throw statementDayNotCredit();
    }
    const { openingCents = current.openingCents, openingDate = current.openingDate } = change;
    const opens = openingCents !== current.openingCents || openingDate !== current.openingDate;
    const closed =
      opens && (await closedMonthRejection(db, userId, current.openingDate, openingDate));
    throw closed || accountNameTaken();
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
