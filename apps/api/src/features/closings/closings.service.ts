import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type AccountCheck,
  type AccountCheckResult,
  type Closing,
  type ClosingAccount,
  type ClosingHint,
  isReconciled,
  monthEnd,
} from "contract";
import { changedMeanwhile } from "../../core/errors/api-error.ts";
import { accountNotFound } from "../accounts/account-errors.ts";
import { findAccount, findAccounts } from "../accounts/accounts.repository.ts";
import { creditLimitMissing } from "../cards/card-errors.ts";
import { findCurrentLimit } from "../cards/cards.repository.ts";
import { closedMonthRejection, laterMonthRejection } from "./closed-months.ts";
import {
  accountsNotReconciled,
  archivedNotInClosing,
  closingNotFound,
  monthNotFinished,
  monthNotStarted,
  pendingNotInAccount,
} from "./closing-errors.ts";
import { closingHints } from "./closing-hints.ts";
import {
  closeMonth as saveClosed,
  findClosing,
  findHintMovements,
  reopenMonth as saveReopened,
  saveAccountCheck,
} from "./closings.repository.ts";

/** Compara lo que hay hoy en el banco con la app. Repetirla corrige la respuesta y vuelve a comparar. */
export async function checkAccount(
  db: D1Database,
  userId: string,
  month: string,
  accountId: string,
  check: AccountCheck,
): Promise<AccountCheckResult> {
  if (`${month}-01` > check.today) throw monthNotStarted(month);
  if (!(await saveAccountCheck(db, userId, month, accountId, check))) {
    throw await checkRejection(db, userId, month, accountId, check);
  }
  const [closing, account] = await Promise.all([
    findClosing(db, userId, month),
    findAccount(db, userId, accountId),
  ]);
  const checked = closing.accounts.find((a) => a.accountId === accountId);
  if (!checked || !account) throw changedMeanwhile();
  const { differenceCents, pendingIds } = checked;
  const difference = { month, today: check.today, differenceCents, pendingIds };
  return { account: checked, hints: await hintsFor(db, userId, account, difference) };
}

type Difference = Pick<ClosingAccount, "differenceCents" | "pendingIds"> & {
  month: string;
  today: string;
};

async function hintsFor(
  db: D1Database,
  userId: string,
  account: Account,
  { differenceCents, month, ...difference }: Difference,
): Promise<ClosingHint[]> {
  if (!differenceCents) return [];
  const found = await findHintMovements(db, userId, month, account.id, differenceCents);
  return closingHints({ account, month, differenceCents, ...difference, ...found });
}

/** La misma comparación, con los pendientes del mes de `today`, sin guardar la respuesta ni empezar un cierre. */
export async function compareAccount(
  db: D1Database,
  userId: string,
  accountId: string,
  { today, answeredCents }: Pick<AccountCheck, "today" | "answeredCents">,
): Promise<AccountComparison> {
  const month = today.slice(0, 7);
  const [closing, account, limitCents] = await Promise.all([
    findClosing(db, userId, month),
    findAccount(db, userId, accountId),
    findCurrentLimit(db, userId, accountId, today),
  ]);
  const current = closing.accounts.find((a) => a.accountId === accountId);
  // En crédito se contesta el disponible: sin límite no se sabe cuánto se debe.
  const limit = account?.kind === "credit" ? limitCents : 0;
  if (!account || !current || limit === null) {
    throw await checkRejection(db, userId, month, accountId, { today, pendingIds: [] });
  }
  const { expectedCents, pendingIds } = current;
  const bankCents = answeredCents - limit;
  const differenceCents = bankCents - expectedCents;
  const hints = await hintsFor(db, userId, account, { month, today, differenceCents, pendingIds });
  return { account, bankCents, expectedCents, differenceCents, pendingIds, hints };
}

export type AccountComparison = Pick<ClosingAccount, "expectedCents" | "pendingIds"> & {
  account: Account;
  bankCents: number;
  differenceCents: number;
  hints: ClosingHint[];
};

/** La base ya rechazó la respuesta; aquí solo se averigua qué decirle a la persona. */
async function checkRejection(
  db: D1Database,
  userId: string,
  month: string,
  accountId: string,
  { today, pendingIds }: Pick<AccountCheck, "today" | "pendingIds">,
): Promise<Error> {
  const account = await findAccount(db, userId, accountId);
  if (!account) return accountNotFound();
  if (account.archived) return archivedNotInClosing(account);
  const closed = await closedMonthRejection(db, userId, month);
  if (closed) return closed;
  if (
    account.kind === "credit" &&
    (await findCurrentLimit(db, userId, accountId, today)) === null
  ) {
    return creditLimitMissing(account);
  }
  return pendingIds.length > 0 ? pendingNotInAccount() : changedMeanwhile();
}

/** Cerrar un mes ya cerrado no es error. */
export async function closeMonth(
  db: D1Database,
  userId: string,
  month: string,
  today: string,
): Promise<Closing> {
  if (today <= monthEnd(month)) throw monthNotFinished(month);
  const written = await saveClosed(db, userId, month, today);
  const closing = await findClosing(db, userId, month);
  if (written || closing.closedAt !== null) return closing;

  const later = await laterMonthRejection(db, userId, month);
  if (later) throw later;
  const accounts = await findAccounts(db, userId);
  const open = closing.accounts.filter((account) => !isReconciled(account, today));
  if (open.length === 0) throw changedMeanwhile();
  throw accountsNotReconciled(
    open.map(({ accountId }) => accounts.find(({ id }) => id === accountId)?.name ?? ""),
  );
}

/** Reabrir un mes ya abierto no es error. */
export async function reopenMonth(db: D1Database, userId: string, month: string): Promise<Closing> {
  if (!(await saveReopened(db, userId, month))) {
    const later = await laterMonthRejection(db, userId, month);
    if (later) throw later;
    const { accounts } = await findClosing(db, userId, month);
    if (!accounts.some(({ answeredCents }) => answeredCents !== null)) throw closingNotFound();
  }
  return findClosing(db, userId, month);
}
