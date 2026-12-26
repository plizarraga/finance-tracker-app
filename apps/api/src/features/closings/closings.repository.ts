import type { D1Database } from "@cloudflare/workers-types";
import { type AccountCheck, type Closing, type ClosingAccount, type Movement } from "contract";
import { auditedBatch, PERSON } from "../../core/audit/audit.ts";
import { undoneAfter } from "../assistants/assistant-changes.ts";
import { ACCOUNT_BALANCE, MOVEMENT_EFFECT } from "../accounts/accounts.repository.ts";
import { creditLimitSql } from "../cards/cards.repository.ts";
import { NEWEST_FIRST } from "../movements/movement-order.ts";
import { IS_EDITABLE, MOVEMENT_COLUMNS } from "../movements/movements.repository.ts";
import { ANSWER_RECONCILED } from "./answer-reconciled.ts";
import { ANSWER_AUDIT, answerId, MONTH_AUDIT } from "./closing-audit.ts";
import { monthIsOpen } from "./closed-months.ts";

/*
 * Una cuenta cuadra si lo que respondió la persona, como saldo, es el de la app sin lo pendiente. Se calcula
 * siempre aquí, también al cerrar: lo guardado solo dice que cuadró alguna vez. Al cerrar se guarda ese saldo
 * en `closed_cents`, y desde entonces es el del mes: el de hoy ya incluye los siguientes. `a` es la cuenta.
 */

/** En crédito se responde el disponible: lo que se debe es el límite de ese día menos eso. */
const bankSql = (answered: string, date: string) =>
  `(CASE a.kind WHEN 'credit' THEN ${answered} - ${creditLimitSql(date)} ELSE ${answered} END)`;

const IN_ACCOUNT = `m.user_id = ?1 AND a.id IN (m.account_id, m.to_account_id)
  AND m.date >= a.opening_date`;
const pendingIn = (pendingIds: string) =>
  `${IN_ACCOUNT} AND m.id IN (SELECT value FROM json_each(${pendingIds}))`;

const expectedSql = (pendingIds: string) => `(${ACCOUNT_BALANCE} - COALESCE((
  SELECT SUM(${MOVEMENT_EFFECT})
  FROM movements m WHERE ${pendingIn(pendingIds)}), 0))`;

const BANK = bankSql("ca.answered_cents", "ca.answered_date");
/**
 * Sin respuesta en el mes `?2`, lo que siga en la cuenta de lo apartado en su cierre anterior: un cheque puede tardar
 * meses en cobrarse, y su mes ya cerrado. Con respuesta manda la suya, aunque esté vacía.
 */
const PENDING = `COALESCE(ca.pending_ids, (
  SELECT json_group_array(p.value) FROM json_each((
    SELECT pc.pending_ids FROM closing_accounts pc
    WHERE pc.user_id = ?1 AND pc.account_id = a.id AND pc.month < ?2
    ORDER BY pc.month DESC LIMIT 1)) p
  WHERE EXISTS (SELECT 1 FROM movements m WHERE ${IN_ACCOUNT} AND m.id = p.value)))`;
const EXPECTED = expectedSql(PENDING);

const ACCOUNTS_OF_MONTH = `accounts a LEFT JOIN closing_accounts ca
  ON ca.user_id = ?1 AND ca.account_id = a.id AND ca.month = ?2`;

type ClosingAccountRow = Omit<
  ClosingAccount,
  "pendingIds" | "answerReconciled" | "differenceCents"
> & { pendingIds: string; answerReconciled: number };
type ClosingRow = Omit<Closing, "accounts">;

/** Un mes sin empezar se lee como abierto y sin respuestas, con lo pendiente del anterior. */
export async function findClosing(db: D1Database, userId: string, month: string): Promise<Closing> {
  const [closing, accounts] = await db.batch<ClosingRow | ClosingAccountRow>([
    db
      .prepare(
        "SELECT month, closed_at AS closedAt FROM month_closings WHERE user_id = ?1 AND month = ?2",
      )
      .bind(userId, month),
    db
      .prepare(
        `SELECT a.id AS accountId, ca.answered_cents AS answeredCents,
           ca.answered_date AS answeredDate, ${PENDING} AS pendingIds,
           ca.reconciled_date AS reconciledDate,
           ${ANSWER_RECONCILED} AS answerReconciled,
           CASE WHEN c.closed_at IS NULL THEN ${BANK} ELSE ca.closed_cents END AS bankCents,
           CASE WHEN c.closed_at IS NULL THEN ${EXPECTED} ELSE ca.closed_cents END AS expectedCents
         FROM ${ACCOUNTS_OF_MONTH}
         LEFT JOIN month_closings c ON c.user_id = ?1 AND c.month = ?2
         WHERE a.user_id = ?1 AND CASE WHEN c.closed_at IS NULL THEN a.archived_at IS NULL
           ELSE ca.closed_cents IS NOT NULL END
         ORDER BY a.sort_order, a.name_search, a.id`,
      )
      .bind(userId, month),
  ]);
  const { closedAt = null } = (closing?.results[0] ?? {}) as Partial<ClosingRow>;
  return {
    month,
    closedAt,
    accounts: ((accounts?.results ?? []) as ClosingAccountRow[]).map((row) => ({
      ...row,
      pendingIds: JSON.parse(row.pendingIds) as string[],
      answerReconciled: row.answerReconciled === 1,
      differenceCents: row.bankCents === null ? null : row.bankCents - row.expectedCents,
    })),
  };
}

export async function findClosings(db: D1Database, userId: string): Promise<ClosingRow[]> {
  const { results } = await db
    .prepare(
      `SELECT month, closed_at AS closedAt FROM month_closings WHERE user_id = ?1
       ORDER BY month DESC`,
    )
    .bind(userId)
    .all<ClosingRow>();
  return results;
}

/**
 * Guarda la respuesta y, si cuadra, la fecha. No escribe si no se puede comprobar esa cuenta. La última respuesta
 * cuadró si `updated_at` es igual a `reconciled_at`; la que no cuadra queda siempre después, aunque el reloj no avance.
 */
export async function saveAccountCheck(
  db: D1Database,
  userId: string,
  month: string,
  accountId: string,
  { today, answeredCents, pendingIds }: AccountCheck,
): Promise<boolean> {
  const values = [
    userId,
    accountId,
    month,
    answeredCents,
    today,
    JSON.stringify([...new Set(pendingIds)]),
    Date.now(),
  ];
  const checkable = `(SELECT a.id, ${bankSql("?4", "?5")} = ${expectedSql("?6")} AS matches, ?7 AS now
    FROM accounts a
    WHERE a.user_id = ?1 AND a.id = ?2 AND a.archived_at IS NULL AND ${monthIsOpen("?3")}
      AND ${bankSql("?4", "?5")} IS NOT NULL
      AND (SELECT COUNT(*) FROM movements m WHERE ${pendingIn("?6")}) = json_array_length(?6)) AS n`;
  const [, saved] = await auditedBatch(
    db,
    {
      userId,
      actor: PERSON,
      scopes: [{ target: ANSWER_AUDIT, ids: [answerId(month, accountId)] }],
    },
    [
      db
        .prepare(
          `INSERT INTO month_closings (user_id, month, created_at, updated_at)
         SELECT ?1, ?3, n.now, n.now FROM ${checkable}
         WHERE true ON CONFLICT DO NOTHING`,
        )
        .bind(...values),
      db
        .prepare(
          `INSERT INTO closing_accounts (user_id, account_id, month, answered_cents, answered_date,
           pending_ids, reconciled_date, reconciled_at, created_at, updated_at)
         SELECT ?1, n.id, ?3, ?4, ?5, ?6, CASE WHEN n.matches THEN ?5 END,
           CASE WHEN n.matches THEN n.now END, n.now, n.now
         FROM ${checkable}
         WHERE true
         ON CONFLICT (user_id, account_id, month) DO UPDATE SET
           answered_cents = excluded.answered_cents, answered_date = excluded.answered_date,
           pending_ids = excluded.pending_ids,
           reconciled_date = COALESCE(excluded.reconciled_date, closing_accounts.reconciled_date),
           reconciled_at = COALESCE(excluded.reconciled_at, closing_accounts.reconciled_at),
           updated_at = CASE WHEN excluded.reconciled_at IS NULL
             THEN MAX(excluded.updated_at, COALESCE(closing_accounts.reconciled_at + 1, 0))
             ELSE excluded.updated_at END
         RETURNING account_id`,
        )
        .bind(...values),
    ],
  );
  return Boolean(saved?.results.length);
}

/**
 * El mes `?2` se puede cerrar el día `?3`: ni él ni uno posterior lo está, y cuadran todas las cuentas no archivadas.
 * Qué es cuadrar lo dice `isReconciled`, en `contract`.
 */
const CLOSABLE = `${monthIsOpen("?2")} AND NOT EXISTS (
  SELECT 1 FROM ${ACCOUNTS_OF_MONTH}
  WHERE a.user_id = ?1 AND a.archived_at IS NULL
    AND NOT (${BANK} IS ${EXPECTED} AND (${ANSWER_RECONCILED} OR ca.answered_date >= ?3)))`;

/** Guarda lo que cuadró y cierra, las dos cosas con la misma condición. */
export async function closeMonth(
  db: D1Database,
  userId: string,
  month: string,
  today: string,
): Promise<boolean> {
  const [, closed] = await auditedBatch(
    db,
    { userId, actor: PERSON, scopes: [{ target: MONTH_AUDIT, ids: [month], action: "close" }] },
    [
      db
        .prepare(
          `UPDATE closing_accounts SET closed_cents = n.cents
         FROM (SELECT a.id, ${BANK} AS cents FROM ${ACCOUNTS_OF_MONTH}
               WHERE a.user_id = ?1 AND a.archived_at IS NULL) AS n
         WHERE closing_accounts.user_id = ?1 AND closing_accounts.month = ?2
           AND closing_accounts.account_id = n.id AND ${CLOSABLE}`,
        )
        .bind(userId, month, today),
      db
        .prepare(
          `UPDATE month_closings SET closed_at = ?4, updated_at = ?4
         WHERE user_id = ?1 AND month = ?2 AND ${CLOSABLE}
         RETURNING month`,
        )
        .bind(userId, month, today, Date.now()),
    ],
  );
  return Boolean(closed?.results.length);
}

/** Solo el último cerrado. Las respuestas se quedan; lo que cuadró se vuelve a calcular. */
export async function reopenMonth(db: D1Database, userId: string, month: string): Promise<boolean> {
  const [reopened] = await auditedBatch(
    db,
    { userId, actor: PERSON, scopes: [{ target: MONTH_AUDIT, ids: [month], action: "reopen" }] },
    [
      db
        .prepare(
          `UPDATE month_closings SET closed_at = NULL, updated_at = ?3
         WHERE user_id = ?1 AND month = ?2 AND closed_at IS NOT NULL
           AND ${monthIsOpen(`date(?2 || '-01', '+1 month')`)}
         RETURNING month`,
        )
        .bind(userId, month, Date.now()),
      db
        .prepare(
          `UPDATE closing_accounts SET closed_cents = NULL
         WHERE user_id = ?1 AND month = ?2 AND EXISTS (
           SELECT 1 FROM month_closings c
           WHERE c.user_id = ?1 AND c.month = ?2 AND c.closed_at IS NULL)`,
        )
        .bind(userId, month),
    ],
  );
  return Boolean(reopened?.results.length);
}

/** `isRecent`: desde la última vez que cuadró la cuenta, por su fecha o porque se registró, cambió o se deshizo después. */
export type HintMovement = Movement & { isRecent: number; isEditable: number };
export type IncomeMovement = Movement & { categoryName: string | null; categoryArchived: number };

/** Entre estos ingresos de la cuenta se buscan sus rendimientos anteriores. */
const RECENT_INCOMES = 100;

/** Los movimientos que pueden explicar `differenceCents`, del más reciente al más viejo. */
export async function findHintMovements(
  db: D1Database,
  userId: string,
  month: string,
  accountId: string,
  differenceCents: number,
): Promise<{ own: HintMovement[]; elsewhere: HintMovement[]; incomes: IncomeMovement[] }> {
  const lastReconciled = (column: string) => `(SELECT ca.${column} FROM closing_accounts ca
    WHERE ca.user_id = ?1 AND ca.account_id = ?2 AND ca.reconciled_at IS NOT NULL
    ORDER BY ca.reconciled_at DESC LIMIT 1)`;
  const reconciledAt = lastReconciled("reconciled_at");
  const isRecent = `(m.date >= COALESCE(${lastReconciled("reconciled_date")}, ?4)
    OR COALESCE(m.updated_at > ${reconciledAt}, 0) OR ${undoneAfter("m.id", reconciledAt)})`;
  const [own, elsewhere, incomes] = await db.batch<HintMovement | IncomeMovement>([
    db
      .prepare(
        `SELECT ${MOVEMENT_COLUMNS}, ${isRecent} AS isRecent, (${IS_EDITABLE}) AS isEditable
         FROM accounts a
         JOIN movements m ON m.user_id = ?1 AND (m.account_id = a.id OR m.to_account_id = a.id)
         WHERE a.user_id = ?1 AND a.id = ?2 AND m.date >= a.opening_date AND abs(m.cents) = abs(?3)
         ORDER BY ${NEWEST_FIRST}`,
      )
      .bind(userId, accountId, differenceCents, `${month}-01`),
    // Lo que falta aquí y está en otra cuenta: salidas si el banco tiene de menos, entradas si tiene de más.
    db
      .prepare(
        `SELECT ${MOVEMENT_COLUMNS}, 1 AS isRecent, 1 AS isEditable
         FROM movements m
         WHERE m.user_id = ?1 AND m.cents = abs(?3) AND m.account_id <> ?2
           AND m.to_account_id IS NOT ?2
           AND (m.type = 'transfer' OR m.type = CASE WHEN ?3 < 0 THEN 'expense' ELSE 'income' END)
           AND ${isRecent} AND ${IS_EDITABLE}
           AND m.date >= (SELECT opening_date FROM accounts WHERE user_id = ?1 AND id = ?2)
         ORDER BY ${NEWEST_FIRST} LIMIT 5`,
      )
      .bind(userId, accountId, differenceCents, `${month}-01`),
    db
      .prepare(
        `SELECT ${MOVEMENT_COLUMNS}, c.name AS categoryName,
           c.archived_at IS NOT NULL AS categoryArchived
         FROM movements m
         LEFT JOIN categories c ON c.user_id = ?1 AND c.id = m.category_id
         WHERE m.user_id = ?1 AND m.account_id = ?2 AND m.type = 'income'
         ORDER BY ${NEWEST_FIRST} LIMIT ${RECENT_INCOMES}`,
      )
      .bind(userId, accountId),
  ]);
  return {
    own: (own?.results ?? []) as HintMovement[],
    elsewhere: (elsewhere?.results ?? []) as HintMovement[],
    incomes: (incomes?.results ?? []) as IncomeMovement[],
  };
}
