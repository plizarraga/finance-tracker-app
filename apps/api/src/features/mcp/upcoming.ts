import type { D1Database } from "@cloudflare/workers-types";
import { type Account, monthToClose, toPesos } from "contract";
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

export const viewCardToPay = ({ account, statementDate, remainingCents, dueDate }: CardToPay) => ({
  account_id: account.id,
  account: account.name,
  statement_date: statementDate,
  amount: toPesos(remainingCents),
  due_date: dueDate,
});

export const findMonthToClose = async (
  db: D1Database,
  userId: string,
  accounts: Account[],
  today: string,
): Promise<string | null> => monthToClose(today, accounts, await findLastClosedMonth(db, userId));
