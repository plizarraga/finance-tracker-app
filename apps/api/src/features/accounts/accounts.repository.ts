import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type AccountChange,
  type NewAccount,
  normalizeText,
  statementPendingCents,
} from "contract";
import { personWriter } from "../../core/audit/audit.ts";
import { monthIsOpen } from "../closings/closed-months.ts";
import { relabelMovements } from "../movements/movement-search.ts";
import { ACCOUNT_AUDIT } from "./account-audit.ts";

type AccountRow = Omit<Account, "earnsYield" | "archived" | "paymentDueDate"> & {
  earnsYield: number;
  archived: number;
  /** Del último corte comparado de una tarjeta; sin él, `null`. */
  dueDate: string | null;
  bankCents: number | null;
  paidCents: number;
};

const toAccount = ({ dueDate, bankCents, paidCents, ...row }: AccountRow): Account => ({
  ...row,
  earnsYield: row.earnsYield === 1,
  archived: row.archived === 1,
  paymentDueDate:
    bankCents !== null && statementPendingCents({ bankCents, paidCents }) > 0 ? dueDate : null,
});

/** Lo que el movimiento `m` le suma a la cuenta `a`, que es su origen o su destino. */
export const MOVEMENT_EFFECT = `CASE WHEN m.to_account_id = a.id OR m.type IN ('income', 'adjustment')
  THEN m.cents ELSE -m.cents END`;

/** El saldo de la cuenta `a` se calcula siempre aquí: apertura + entradas − salidas desde esa fecha. */
export const ACCOUNT_BALANCE = `(a.opening_cents
  + COALESCE((
      SELECT SUM(${MOVEMENT_EFFECT})
      FROM movements m
      WHERE m.user_id = ?1 AND m.account_id = a.id AND m.date >= a.opening_date), 0)
  + COALESCE((
      SELECT SUM(${MOVEMENT_EFFECT})
      FROM movements m
      WHERE m.user_id = ?1 AND m.to_account_id = a.id AND m.date >= a.opening_date), 0))`;

/** Lo que se ha pagado del corte `cs` de la tarjeta `a`: lo que entró después, sea pago, devolución o ajuste. */
export const STATEMENT_PAID = `(COALESCE((
      SELECT SUM(m.cents) FROM movements m
      WHERE m.user_id = a.user_id AND m.account_id = a.id AND m.date > cs.statement_date
        AND m.type IN ('income', 'adjustment') AND m.cents > 0), 0)
  + COALESCE((
      SELECT SUM(m.cents) FROM movements m
      WHERE m.user_id = a.user_id AND m.to_account_id = a.id AND m.date > cs.statement_date), 0))`;

/** Une a la tarjeta `a` su último corte comparado `cs`, de los que todavía tiene con su día de corte y su apertura. */
export const LAST_STATEMENT = `card_statements cs ON cs.user_id = a.user_id AND cs.account_id = a.id
    AND cs.statement_date = (
      SELECT MAX(last.statement_date) FROM card_statements last
      WHERE last.user_id = a.user_id AND last.account_id = a.id
        AND last.statement_date >= a.opening_date
        AND CAST(substr(last.statement_date, 9) AS INTEGER) = a.statement_day)`;

const SELECT_ACCOUNTS = `
  SELECT a.id, a.name, a.kind, a.opening_cents AS openingCents, a.opening_date AS openingDate,
    a.earns_yield AS earnsYield, a.sort_order AS sortOrder, a.archived_at IS NOT NULL AS archived,
    a.statement_day AS statementDay, ${ACCOUNT_BALANCE} AS balanceCents,
    (SELECT MAX(ca.reconciled_date) FROM closing_accounts ca
     WHERE ca.user_id = ?1 AND ca.account_id = a.id) AS lastReconciledDate,
    cs.due_date AS dueDate, cs.bank_cents AS bankCents, ${STATEMENT_PAID} AS paidCents
  FROM accounts a
  LEFT JOIN ${LAST_STATEMENT}
  WHERE a.user_id = ?1`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db.prepare(`${SELECT_ACCOUNTS} AND a.id = ?2`).bind(userId, id);

export async function findAccounts(db: D1Database, userId: string): Promise<Account[]> {
  const { results } = await db
    .prepare(`${SELECT_ACCOUNTS} ORDER BY a.sort_order, a.name_search, a.id`)
    .bind(userId)
    .all<AccountRow>();
  return results.map(toAccount);
}

export async function findAccount(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Account | undefined> {
  const row = await selectOne(db, userId, id).first<AccountRow>();
  return row ? toAccount(row) : undefined;
}

/** Todas las escrituras son de la persona y quedan en la bitácora. */
const writeAudited = personWriter<AccountRow>(ACCOUNT_AUDIT);

type WriteResult = { written: boolean; current: Account | undefined };

/** No inserta si ya existe el `id` o el nombre, ni con apertura en un mes cerrado; `current` es lo que quedó con ese `id`. */
export async function insertAccount(
  db: D1Database,
  userId: string,
  id: string,
  input: NewAccount,
): Promise<WriteResult> {
  const [inserted, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
           earns_yield, sort_order, created_at, updated_at, statement_day)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11
         WHERE ${monthIsOpen("?7")}
         ON CONFLICT DO NOTHING RETURNING id`,
      )
      .bind(
        userId,
        id,
        input.name,
        normalizeText(input.name),
        input.kind,
        input.openingCents,
        input.openingDate,
        Number(input.earnsYield),
        input.sortOrder,
        Date.now(),
        input.statementDay ?? null,
      ),
    selectOne(db, userId, id),
  ]);
  return result(inserted, found);
}

/**
 * Hay un movimiento de la cuenta entre la apertura guardada y la nueva (`?3`): al mover la fecha entraría
 * al saldo o saldría de él. Sin fecha nueva no se cumple nunca, porque comparar con `NULL` no es cierto.
 * Una condición por columna, para que cada una use su índice.
 */
const HAS_MOVEMENTS_BETWEEN = ["account_id", "to_account_id"]
  .map(
    (column) => `EXISTS (
         SELECT 1 FROM movements m
         WHERE m.user_id = ?1 AND m.${column} = ?2
           AND m.date >= min(accounts.opening_date, ?3) AND m.date < max(accounts.opening_date, ?3))`,
  )
  .join(" OR ");

/** Trae la cuenta solo si la fecha nueva no se puede. Va en el mismo `batch`, para saber qué frenó el cambio. */
const selectOpeningBlocked = (
  db: D1Database,
  userId: string,
  id: string,
  openingDate: string | null,
) =>
  db
    .prepare(
      `SELECT id FROM accounts WHERE user_id = ?1 AND id = ?2 AND (${HAS_MOVEMENTS_BETWEEN})`,
    )
    .bind(userId, id, openingDate);

/** La apertura queda igual, o ni la guardada ni la nueva caen en un mes cerrado. */
const OPENING_ALLOWED = `(
  (COALESCE(?3, opening_date) = opening_date AND COALESCE(?7, opening_cents) = opening_cents)
  OR ${monthIsOpen("min(accounts.opening_date, COALESCE(?3, accounts.opening_date))")})`;

/**
 * Cambia solo lo que venga en `change`. No escribe nada si el nombre ya es de otra cuenta, si la nueva
 * fecha de apertura dejaría movimientos del otro lado, si toca un mes cerrado o si pone día de corte a una
 * cuenta que no es de crédito; al dejar de serlo, lo pierde.
 */
export async function updateAccount(
  db: D1Database,
  userId: string,
  id: string,
  change: AccountChange,
): Promise<WriteResult & { openingBlocked: boolean }> {
  const { name, kind, openingCents, openingDate, earnsYield, sortOrder, statementDay } = change;
  // El día de corte lo respeta la importación, así que cambiarlo no cuenta como editar la cuenta.
  const onlyStatementDay = Object.keys(change).join() === "statementDay";
  const update = db
    .prepare(
      `UPDATE OR IGNORE accounts SET
         opening_date = COALESCE(?3, opening_date), name = COALESCE(?4, name),
         name_search = COALESCE(?5, name_search), kind = COALESCE(?6, kind),
         opening_cents = COALESCE(?7, opening_cents), earns_yield = COALESCE(?8, earns_yield),
         sort_order = COALESCE(?9, sort_order), updated_at = COALESCE(?10, updated_at),
         statement_day = CASE WHEN COALESCE(?6, kind) <> 'credit' THEN NULL
           WHEN ?11 THEN ?12 ELSE statement_day END
       WHERE user_id = ?1 AND id = ?2 AND NOT (${HAS_MOVEMENTS_BETWEEN}) AND ${OPENING_ALLOWED}
         AND (?12 IS NULL OR COALESCE(?6, kind) = 'credit')
       RETURNING id`,
    )
    .bind(
      userId,
      id,
      openingDate ?? null,
      name ?? null,
      name === undefined ? null : normalizeText(name),
      kind ?? null,
      openingCents ?? null,
      earnsYield === undefined ? null : Number(earnsYield),
      sortOrder ?? null,
      onlyStatementDay ? null : Date.now(),
      Number(statementDay !== undefined),
      statementDay ?? null,
    );
  const relabel =
    name === undefined
      ? []
      : [
          relabelMovements(db, userId, "account_id", id),
          relabelMovements(db, userId, "to_account_id", id),
        ];
  const results = await writeAudited(db, userId, id, [
    update,
    selectOne(db, userId, id),
    selectOpeningBlocked(db, userId, id, openingDate ?? null),
    ...relabel,
  ]);
  return {
    ...result(results[0], results[1]),
    openingBlocked: Boolean(results[2]?.results.length),
  };
}

export async function updateAccountArchived(
  db: D1Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<Account | undefined> {
  const now = Date.now();
  const [, found] = await writeAudited(
    db,
    userId,
    id,
    [
      db
        .prepare(
          `UPDATE accounts SET archived_at = ?3, updated_at = ?4
         WHERE user_id = ?1 AND id = ?2 AND (archived_at IS NULL) = ?5`,
        )
        .bind(userId, id, archived ? now : null, now, Number(archived)),
      selectOne(db, userId, id),
    ],
    archived ? "archive" : "restore",
  );
  return result(undefined, found).current;
}

function result(
  written: { results: unknown[] } | undefined,
  found: { results: AccountRow[] } | undefined,
): WriteResult {
  const row = found?.results[0];
  return { written: Boolean(written?.results.length), current: row && toAccount(row) };
}
