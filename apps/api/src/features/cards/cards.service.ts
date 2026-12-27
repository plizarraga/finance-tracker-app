import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  availableCredit,
  type Card,
  type CardOverview,
  type CardStatement,
  type CreditLimit,
  lastStatementDate,
  minimumPaymentError,
  monthEnd,
  type PurchaseMove,
  shiftStatementDate,
  type StatementCapture,
  statementDateOf,
  statementDueDate,
  statementPendingCents,
  suggestPurchases,
} from "contract";
import { changedMeanwhile } from "../../core/errors/api-error.ts";
import { accountNotFound } from "../accounts/account-errors.ts";
import { findAccount } from "../accounts/accounts.repository.ts";
import {
  dueDateBeforeStatement,
  minimumOverStatement,
  notACreditCard,
  purchasesNotInStatement,
  statementNotFinished,
  statementNotFound,
} from "./card-errors.ts";
import {
  deleteCreditLimit,
  findCardFigures,
  findCreditLimits,
  findCurrentLimit,
  movePurchases,
  readStatement,
  saveCreditLimit,
  saveStatement,
} from "./cards.repository.ts";

async function requireCard(db: D1Database, userId: string, id: string): Promise<Account> {
  const account = await findAccount(db, userId, id);
  if (!account) throw accountNotFound();
  if (account.kind !== "credit") throw notACreditCard(account);
  return account;
}

async function requireStatement(db: D1Database, userId: string, id: string, date: string) {
  const card = await requireCard(db, userId, id);
  if (card.statementDay !== Number(date.slice(8)) || date < card.openingDate) {
    throw statementNotFound(card, date);
  }
  return card;
}

const suggestedDueDate = (statementDate: string) => monthEnd(statementDate.slice(0, 7));

/** El corte que sigue: el de hoy en adelante, o el primero si la cuenta todavía no abre. */
function nextStatementDate(card: Account, today: string): string | null {
  const from = today > card.openingDate ? today : card.openingDate;
  return card.statementDay === null ? null : statementDateOf(from, card.statementDay);
}

/** Lo que la lista de cuentas dice de cada tarjeta, por su id. Lo mismo que `getCard`, con una sola consulta. */
export async function getCardOverviews(
  db: D1Database,
  userId: string,
  accounts: Account[],
  today: string,
): Promise<Map<string, CardOverview>> {
  const figures = new Map(
    (await findCardFigures(db, userId, today)).map((one) => [one.accountId, one]),
  );
  return new Map(
    accounts.flatMap((account) => {
      const found = figures.get(account.id);
      if (!found) return [];
      const { limitCents, statementDate, dueDate } = found;
      const statement = statementDate && {
        remainingCents: Math.max(0, statementPendingCents(found)),
        dueDate: statementDueDate({
          captured: dueDate === null ? null : { dueDate },
          suggestedDueDate: suggestedDueDate(statementDate),
        }),
      };
      return [
        [
          account.id,
          {
            limitCents,
            statement: statement || null,
            nextStatementDate: nextStatementDate(account, today),
          },
        ],
      ];
    }),
  );
}

export async function getCard(
  db: D1Database,
  userId: string,
  id: string,
  today: string,
): Promise<Card> {
  const card = await requireCard(db, userId, id);
  const [limits, limitCents] = await Promise.all([
    findCreditLimits(db, userId, id),
    findCurrentLimit(db, userId, id, today),
  ]);
  const statementDay = card.statementDay;
  const owedCents = 0 - card.balanceCents;
  const lastDate = statementDay === null ? null : lastStatementDate(today, statementDay);
  // Antes de la apertura no hay nada registrado: ese corte no se puede comparar.
  const hasStatement = lastDate !== null && lastDate >= card.openingDate;
  const nextDate = nextStatementDate(card, today);
  return {
    accountId: id,
    statementDay,
    limitCents,
    limits,
    availableCents: availableCredit(limitCents, owedCents),
    owedCents,
    currentStatement: hasStatement ? await statementOf(db, userId, card, lastDate) : null,
    nextStatement: nextDate
      ? { date: nextDate, suggestedDueDate: suggestedDueDate(nextDate) }
      : null,
  };
}

async function statementOf(
  db: D1Database,
  userId: string,
  card: Account,
  date: string,
): Promise<CardStatement> {
  const { figures, near, moved, captured } = await readStatement(db, userId, card.id, date);
  const askedCents = figures.outUntil - figures.inUntil - card.openingCents;
  const paidCents = figures.inAfter;
  const bankCents = captured?.bankCents ?? null;
  const pendingCents = statementPendingCents({ bankCents, askedCents, paidCents });
  const differenceCents = (bankCents ?? 0) - askedCents;
  const candidates = differenceCents < 0 ? near : [];
  return {
    date,
    askedCents,
    paidCents,
    remainingCents: Math.max(0, pendingCents),
    overpaidCents: Math.max(0, 0 - pendingCents),
    afterCents: figures.outAfter,
    suggestedDueDate: suggestedDueDate(date),
    movedPurchases: moved,
    captured: captured
      ? {
          ...captured,
          differenceCents,
          candidates,
          suggestedIds: suggestPurchases(candidates, 0 - differenceCents),
        }
      : null,
  };
}

export async function setCreditLimit(
  db: D1Database,
  userId: string,
  id: string,
  limit: CreditLimit,
): Promise<CreditLimit[]> {
  await requireCard(db, userId, id);
  if (!(await saveCreditLimit(db, userId, id, limit))) throw changedMeanwhile();
  return findCreditLimits(db, userId, id);
}

/** Quitar un límite que ya no existe no es error. */
export async function removeCreditLimit(
  db: D1Database,
  userId: string,
  id: string,
  fromDate: string,
): Promise<CreditLimit[]> {
  await requireCard(db, userId, id);
  await deleteCreditLimit(db, userId, id, fromDate);
  return findCreditLimits(db, userId, id);
}

export async function captureStatement(
  db: D1Database,
  userId: string,
  id: string,
  date: string,
  { today, ...captured }: StatementCapture,
): Promise<CardStatement> {
  const card = await requireStatement(db, userId, id, date);
  if (date >= today) throw statementNotFinished(date);
  if (captured.dueDate < date) throw dueDateBeforeStatement(date);
  const minimumError = minimumPaymentError(captured.minimumCents ?? null, captured.bankCents);
  if (minimumError) throw minimumOverStatement(minimumError);
  if (!(await saveStatement(db, userId, id, date, captured))) throw changedMeanwhile();
  return statementOf(db, userId, card, date);
}

/** Aplica lo que la persona confirmó y devuelve el corte como queda. */
export async function moveCardPurchases(
  db: D1Database,
  userId: string,
  id: string,
  date: string,
  move: PurchaseMove,
): Promise<CardStatement> {
  const card = await requireStatement(db, userId, id, date);
  const nextDate = shiftStatementDate(date, 1);
  if (!(await movePurchases(db, userId, id, date, nextDate, move))) throw purchasesNotInStatement();
  return statementOf(db, userId, card, date);
}
