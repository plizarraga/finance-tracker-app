import type { D1Database } from "@cloudflare/workers-types";
import { type Account, addDays, monthEnd } from "contract";
import { getCard } from "../cards/cards.service.ts";
import { findLastClosedMonth } from "../closings/closed-months.ts";

export type CardToPay = {
  account: Account;
  statementDate: string;
  remainingCents: number;
  dueDate: string;
};

/** Las tarjetas con algo por pagar de su último corte. */
export async function findCardsToPay(
  db: D1Database,
  userId: string,
  accounts: Account[],
  today: string,
): Promise<CardToPay[]> {
  const cards = await Promise.all(
    accounts
      .filter(({ kind, archived }) => kind === "credit" && !archived)
      .map(async (account) => ({
        account,
        statement: (await getCard(db, userId, account.id, today)).currentStatement,
      })),
  );
  return cards.flatMap(({ account, statement }) =>
    statement && statement.remainingCents > 0
      ? {
          account,
          statementDate: statement.date,
          remainingCents: statement.remainingCents,
          dueDate: statement.captured?.dueDate ?? statement.suggestedDueDate,
        }
      : [],
  );
}

/** El último mes terminado, si sigue abierto y alguna cuenta ya existía. */
export async function findMonthToClose(
  db: D1Database,
  userId: string,
  accounts: Account[],
  today: string,
): Promise<string | null> {
  const month = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const existed = accounts.some((a) => !a.archived && a.openingDate <= monthEnd(month));
  const lastClosed = await findLastClosedMonth(db, userId);
  return existed && (lastClosed === null || lastClosed < month) ? month : null;
}
