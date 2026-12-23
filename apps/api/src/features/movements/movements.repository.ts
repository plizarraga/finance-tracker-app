import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import {
  type Movement,
  type MovementFilters,
  type MovementListQuery,
  type MovementPage,
  type MovementTotal,
  type MovementTotalsQuery,
  type TotalGroup,
  searchWords,
} from "contract";
import { ownSearchText, searchSql, wordStart } from "./movement-search.ts";

/** Lo que la persona decide de un movimiento, con las tres referencias siempre presentes. */
export type MovementContent = Pick<
  Movement,
  "type" | "date" | "cents" | "accountId" | "toAccountId" | "categoryId" | "name" | "note"
>;

const COLUMNS = `m.id, m.type, m.date, m.cents, m.account_id AS accountId,
  m.to_account_id AS toAccountId, m.category_id AS categoryId, m.name, m.note, m.source,
  m.created_at AS createdAt, m.updated_at AS updatedAt`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db
    .prepare(`SELECT ${COLUMNS} FROM movements m WHERE m.user_id = ?1 AND m.id = ?2`)
    .bind(userId, id);

/*
 * Altas y ediciones comparten parámetros (`contentValues`) y condiciones. `n` es el movimiento nuevo como
 * una fila, y las reglas que dependen de las cuentas y la categoría se cumplen dentro de la sentencia:
 * si algo no se puede, no escribe nada y el servicio averigua por qué.
 */
const NEW_ROW = `(SELECT ?2 AS id, ?3 AS type, ?4 AS date, ?5 AS cents, ?6 AS account_id,
  ?7 AS to_account_id, ?8 AS category_id, ?9 AS name, ?10 AS note, ?11 AS text, ?12 AS now) AS n`;

const contentValues = (userId: string, id: string, movement: MovementContent) => [
  userId,
  id,
  movement.type,
  movement.date,
  movement.cents,
  movement.accountId,
  movement.toAccountId,
  movement.categoryId,
  movement.name,
  movement.note,
  ownSearchText(movement),
  Date.now(),
];

/** Lo que ya usaba el movimiento (`m`) se puede conservar aunque esté archivado. */
const allowed = (editing: boolean) => {
  const kept = (condition: string) => (editing ? ` OR ${condition}` : "");
  const accountIsOpen = (column: string) =>
    `EXISTS (SELECT 1 FROM accounts a
             WHERE a.user_id = ?1 AND a.id = n.${column} AND a.opening_date <= n.date
               AND (a.archived_at IS NULL${kept("a.id IN (m.account_id, m.to_account_id)")}))`;
  return `${accountIsOpen("account_id")}
    AND (n.to_account_id IS NULL OR ${accountIsOpen("to_account_id")})
    AND (n.category_id IS NULL OR EXISTS (
      SELECT 1 FROM categories c
      WHERE c.user_id = ?1 AND c.id = n.category_id AND c.kind = n.type
        AND (c.archived_at IS NULL${kept("c.id = m.category_id")})))`;
};

/** Un movimiento anterior a la apertura de alguna de sus cuentas es de solo lectura. */
const IS_CURRENT = `NOT EXISTS (
  SELECT 1 FROM accounts o
  WHERE o.user_id = ?1 AND o.id IN (m.account_id, m.to_account_id) AND o.opening_date > m.date)`;

type WriteResult = { written: boolean; current: Movement | undefined };

/** `current` es lo que quedó con ese `id`, se haya escrito o no. */
async function writeAndRead(
  db: D1Database,
  write: D1PreparedStatement,
  read: D1PreparedStatement,
): Promise<WriteResult> {
  const [written, found] = await db.batch<Movement>([write, read]);
  return { written: Boolean(written?.results.length), current: found?.results[0] };
}

export function insertMovement(
  db: D1Database,
  userId: string,
  id: string,
  movement: MovementContent,
): Promise<WriteResult> {
  const insert = db
    .prepare(
      `INSERT INTO movements (user_id, id, type, date, cents, account_id, to_account_id, category_id,
         name, note, search, source, created_at, updated_at)
       SELECT ?1, n.id, n.type, n.date, n.cents, n.account_id, n.to_account_id, n.category_id,
         n.name, n.note, ${searchSql("n", "n.text")}, 'app', n.now, n.now
       FROM ${NEW_ROW}
       WHERE ${allowed(false)}
       ON CONFLICT (user_id, id) DO NOTHING RETURNING id`,
    )
    .bind(...contentValues(userId, id, movement));
  return writeAndRead(db, insert, selectOne(db, userId, id));
}

export function updateMovement(
  db: D1Database,
  userId: string,
  id: string,
  movement: MovementContent,
): Promise<WriteResult> {
  const update = db
    .prepare(
      `UPDATE movements AS m SET type = n.type, date = n.date, cents = n.cents,
         account_id = n.account_id, to_account_id = n.to_account_id, category_id = n.category_id,
         name = n.name, note = n.note, search = ${searchSql("n", "n.text")}, updated_at = n.now
       FROM ${NEW_ROW}
       WHERE m.user_id = ?1 AND m.id = ?2 AND ${IS_CURRENT} AND ${allowed(true)}
       RETURNING id`,
    )
    .bind(...contentValues(userId, id, movement));
  return writeAndRead(db, update, selectOne(db, userId, id));
}

/** Devuelve el movimiento si sigue ahí porque es de solo lectura. */
export async function deleteMovement(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Movement | undefined> {
  const remove = db
    .prepare(`DELETE FROM movements AS m WHERE m.user_id = ?1 AND m.id = ?2 AND ${IS_CURRENT}`)
    .bind(userId, id);
  return (await writeAndRead(db, remove, selectOne(db, userId, id))).current;
}

type Condition = [sql: string, ...values: (string | number)[]];

/** Condiciones de los filtros. Cada palabra de `q` debe iniciar una palabra de `search`. */
function conditionsOf(userId: string, filters: MovementFilters): Condition[] {
  const { type, accountId, categoryId, q, from, to } = filters;
  const conditions: Condition[] = [["m.user_id = ?", userId]];
  if (type) conditions.push(["m.type = ?", type]);
  if (accountId) {
    conditions.push(["(m.account_id = ? OR m.to_account_id = ?)", accountId, accountId]);
  }
  if (categoryId) conditions.push(["m.category_id = ?", categoryId]);
  if (from) conditions.push(["m.date >= ?", from]);
  if (to) conditions.push(["m.date <= ?", to]);
  for (const word of searchWords(q ?? ""))
    conditions.push(["instr(m.search, ?) > 0", wordStart(word)]);
  return conditions;
}

const whereSql = (conditions: Condition[]) => conditions.map(([sql]) => sql).join(" AND ");
const valuesOf = (conditions: Condition[]) => conditions.flatMap(([, ...values]) => values);

export async function findMovements(
  db: D1Database,
  userId: string,
  { cursor, limit, ...filters }: MovementListQuery,
): Promise<MovementPage> {
  const conditions = conditionsOf(userId, filters);
  if (cursor) {
    const [date = "", id = ""] = cursor.split(",");
    conditions.push(["(m.date, m.id) < (?, ?)", date, id]);
  }
  // Una de más, para saber si hay otra página.
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM movements m WHERE ${whereSql(conditions)}
       ORDER BY m.date DESC, m.id DESC LIMIT ?`,
    )
    .bind(...valuesOf(conditions), limit + 1)
    .all<Movement>();
  const movements = results.slice(0, limit);
  const last = movements.at(-1);
  const hasMore = results.length > limit && last;
  return { movements, nextCursor: hasMore ? `${last.date},${last.id}` : null };
}

const GROUP_KEYS: Record<TotalGroup, string> = {
  none: "NULL",
  month: "substr(m.date, 1, 7)",
  category: "m.category_id",
  account: "m.account_id",
};

export async function sumMovements(
  db: D1Database,
  userId: string,
  { groupBy, ...filters }: MovementTotalsQuery,
): Promise<MovementTotal[]> {
  const conditions = conditionsOf(userId, filters);
  // Agrupar en el mismo orden en que se devuelve ahorra una pasada y deja usar el índice de la categoría.
  const { results } = await db
    .prepare(
      `SELECT m.type, ${GROUP_KEYS[groupBy]} AS key,
         ${groupBy === "account" ? "m.to_account_id" : "NULL"} AS toAccountId,
         SUM(m.cents) AS cents, COUNT(*) AS count,
         CAST(ROUND(AVG(m.cents)) AS INTEGER) AS averageCents
       FROM movements m WHERE ${whereSql(conditions)}
       GROUP BY 2, 1, 3 ORDER BY 2, 1, 3`,
    )
    .bind(...valuesOf(conditions))
    .all<MovementTotal>();
  return results;
}
