import type { D1Database } from "@cloudflare/workers-types";
import { type Account, type AccountChange, type NewAccount, normalizeText } from "contract";
import { relabelMovements } from "../movements/movement-search.ts";

type AccountRow = Omit<Account, "earnsYield" | "archived"> & {
  earnsYield: number;
  archived: number;
};

const toAccount = (row: AccountRow): Account => ({
  ...row,
  earnsYield: row.earnsYield === 1,
  archived: row.archived === 1,
});

/** El saldo se calcula siempre aquí: apertura + entradas − salidas con fecha desde la apertura. */
const SELECT_ACCOUNTS = `
  SELECT a.id, a.name, a.kind, a.opening_cents AS openingCents, a.opening_date AS openingDate,
    a.earns_yield AS earnsYield, a.sort_order AS sortOrder, a.archived_at IS NOT NULL AS archived,
    a.opening_cents
      + COALESCE((
          SELECT SUM(CASE WHEN m.type IN ('income', 'adjustment') THEN m.cents ELSE -m.cents END)
          FROM movements m
          WHERE m.user_id = ?1 AND m.account_id = a.id AND m.date >= a.opening_date), 0)
      + COALESCE((
          SELECT SUM(m.cents)
          FROM movements m
          WHERE m.user_id = ?1 AND m.to_account_id = a.id AND m.date >= a.opening_date), 0)
      AS balanceCents
  FROM accounts a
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

type WriteResult = { written: boolean; current: Account | undefined };

/** No inserta si ya existe el `id` o el nombre; `current` es lo que quedó con ese `id`. */
export async function insertAccount(
  db: D1Database,
  userId: string,
  id: string,
  input: NewAccount,
): Promise<WriteResult> {
  const [inserted, found] = await db.batch<AccountRow>([
    db
      .prepare(
        `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
           earns_yield, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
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

/**
 * Cambia solo lo que venga en `change`. No escribe nada si el nombre ya es de otra cuenta o si la nueva
 * fecha de apertura dejaría movimientos del otro lado.
 */
export async function updateAccount(
  db: D1Database,
  userId: string,
  id: string,
  change: AccountChange,
): Promise<WriteResult & { openingBlocked: boolean }> {
  const { name, kind, openingCents, openingDate, earnsYield, sortOrder } = change;
  const update = db
    .prepare(
      `UPDATE OR IGNORE accounts SET
         opening_date = COALESCE(?3, opening_date), name = COALESCE(?4, name),
         name_search = COALESCE(?5, name_search), kind = COALESCE(?6, kind),
         opening_cents = COALESCE(?7, opening_cents), earns_yield = COALESCE(?8, earns_yield),
         sort_order = COALESCE(?9, sort_order), updated_at = ?10
       WHERE user_id = ?1 AND id = ?2 AND NOT (${HAS_MOVEMENTS_BETWEEN})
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
      Date.now(),
    );
  const relabel =
    name === undefined
      ? []
      : [
          relabelMovements(db, userId, "account_id", id),
          relabelMovements(db, userId, "to_account_id", id),
        ];
  const results = await db.batch<AccountRow>([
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
  const [, found] = await db.batch<AccountRow>([
    db
      .prepare(
        `UPDATE accounts SET archived_at = ?3, updated_at = ?4
         WHERE user_id = ?1 AND id = ?2 AND (archived_at IS NULL) = ?5`,
      )
      .bind(userId, id, archived ? now : null, now, Number(archived)),
    selectOne(db, userId, id),
  ]);
  return result(undefined, found).current;
}

function result(
  written: { results: unknown[] } | undefined,
  found: { results: AccountRow[] } | undefined,
): WriteResult {
  const row = found?.results[0];
  return { written: Boolean(written?.results.length), current: row && toAccount(row) };
}
