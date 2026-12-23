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
import { statementDateSql } from "../cards/statement-date.ts";
import { monthIsOpen } from "../closings/closed-months.ts";
import { followsDueDateSql, nextDueDateSql } from "../templates/template-schedule.ts";
import { referencesAllowed } from "./movement-references.ts";
import { ownSearchText, searchSql, wordStart } from "./movement-search.ts";

/** Lo que la persona decide de un movimiento, con las tres referencias siempre presentes. */
export type MovementContent = Pick<
  Movement,
  "type" | "date" | "cents" | "accountId" | "toAccountId" | "categoryId" | "name" | "note"
>;

/** La plantilla con la que se registra y la fecha que tocaba. Solo se deciden al crear. */
export type TemplateUse = Pick<Movement, "templateId" | "templateDueDate">;

/** Lo que se lee de un movimiento `m`. */
export const MOVEMENT_COLUMNS = `m.id, m.type, m.date, m.cents, m.account_id AS accountId,
  m.to_account_id AS toAccountId, m.category_id AS categoryId, m.name, m.note, m.source,
  m.template_id AS templateId, m.template_due_date AS templateDueDate,
  m.statement_date AS statementDate,
  m.created_at AS createdAt, m.updated_at AS updatedAt`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db
    .prepare(`SELECT ${MOVEMENT_COLUMNS} FROM movements m WHERE m.user_id = ?1 AND m.id = ?2`)
    .bind(userId, id);

/*
 * Altas y ediciones comparten parámetros (`contentValues`) y condiciones. `n` es el movimiento nuevo como
 * una fila, y las reglas que dependen de las cuentas y la categoría se cumplen dentro de la sentencia:
 * si algo no se puede, no escribe nada y el servicio averigua por qué.
 */
const NEW_FIELDS = `?2 AS id, ?3 AS type, ?4 AS date, ?5 AS cents, ?6 AS account_id,
  ?7 AS to_account_id, ?8 AS category_id, ?9 AS name, ?10 AS note, ?11 AS text, ?12 AS now`;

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

/** Un movimiento anterior a la apertura de alguna de sus cuentas, o de un mes cerrado, es de solo lectura. */
export const IS_EDITABLE = `NOT EXISTS (
  SELECT 1 FROM accounts o
  WHERE o.user_id = ?1 AND o.id IN (m.account_id, m.to_account_id) AND o.opening_date > m.date)
  AND ${monthIsOpen("m.date")}`;

/** Lo que solo lleva un movimiento que se restaura. */
export type RestoredFields = { restore: boolean; statementDate: string | null };

type WriteResult = { written: boolean; current: Movement | undefined };

/** `current` es lo que quedó con ese `id`, se haya escrito o no. `before` va antes, en el mismo `batch`. */
async function writeAndRead(
  db: D1Database,
  write: D1PreparedStatement,
  read: D1PreparedStatement,
  before: D1PreparedStatement[] = [],
): Promise<WriteResult> {
  const [written, found] = (await db.batch<Movement>([...before, write, read])).slice(-2);
  return { written: Boolean(written?.results.length), current: found?.results[0] };
}

/** Si la plantilla ya no existe, los dos campos quedan en `NULL`: el movimiento se guarda sin ella. */
const templateField = (value: string) =>
  `(SELECT ${value} FROM templates t WHERE t.user_id = ?1 AND t.id = ?13)`;

/**
 * El corte de una compra restaurada: solo el siguiente al que le toca, como al pasarla. Con cualquier otro queda
 * en `NULL`, también si mientras tanto cambió el día de corte: no es razón para no restaurarla.
 */
const STATEMENT_FIELD = `(SELECT ?15 FROM accounts a WHERE a.user_id = ?1 AND a.id = ?6
    AND a.kind = 'credit' AND ?15 = date(${statementDateSql("?4", "a.statement_day")}, '+1 month'))`;

/**
 * El movimiento nuevo, solo si se puede guardar. La plantilla avanza y el movimiento se inserta desde esta
 * misma fuente, así que o pasan las dos cosas o ninguna.
 */
const insertable = (restore: boolean) => `
  (SELECT ${NEW_FIELDS}, ${templateField("t.id")} AS template_id,
     ${templateField("?14")} AS template_due_date, ${STATEMENT_FIELD} AS statement_date) AS n
  WHERE NOT EXISTS (SELECT 1 FROM movements m WHERE m.user_id = ?1 AND m.id = n.id)
    AND NOT EXISTS (
      SELECT 1 FROM movements m
      WHERE m.user_id = ?1 AND m.template_id = n.template_id
        AND m.template_due_date = n.template_due_date)
    AND ${monthIsOpen("n.date")}
    AND ${referencesAllowed({ dated: true, restore })}`;

export function insertMovement(
  db: D1Database,
  userId: string,
  id: string,
  movement: MovementContent,
  { templateId, templateDueDate }: TemplateUse,
  { restore, statementDate }: RestoredFields,
): Promise<WriteResult> {
  const source = insertable(restore);
  const values = [
    ...contentValues(userId, id, movement),
    templateId,
    templateDueDate,
    statementDate,
  ];
  // Antes de insertar: después ya no se distinguiría un alta nueva de una repetida.
  const useTemplate = db
    .prepare(
      `UPDATE templates AS t SET last_used_at = n.now, updated_at = n.now,
         next_date = CASE WHEN t.next_date = n.template_due_date
           THEN ${nextDueDateSql("t", "t.next_date")} ELSE t.next_date END
       FROM ${source} AND t.user_id = ?1 AND t.id = n.template_id`,
    )
    .bind(...values);
  const insert = db
    .prepare(
      `INSERT INTO movements (user_id, id, type, date, cents, account_id, to_account_id, category_id,
         name, note, search, source, template_id, template_due_date, statement_date,
         created_at, updated_at)
       SELECT ?1, n.id, n.type, n.date, n.cents, n.account_id, n.to_account_id, n.category_id,
         n.name, n.note, ${searchSql("n", "n.text")}, 'app',
         n.template_id, n.template_due_date, n.statement_date, n.now, n.now
       FROM ${source}
       RETURNING id`,
    )
    .bind(...values);
  return writeAndRead(db, insert, selectOne(db, userId, id), templateId ? [useTemplate] : []);
}

/** Ya hay un movimiento de esa fecha de la plantilla, y la plantilla sigue existiendo. */
export async function isTemplateDateRecorded(
  db: D1Database,
  userId: string,
  { templateId, templateDueDate }: TemplateUse,
): Promise<boolean> {
  const found = await db
    .prepare(
      `SELECT 1 FROM movements m JOIN templates t ON t.user_id = m.user_id AND t.id = m.template_id
       WHERE m.user_id = ?1 AND m.template_id = ?2 AND m.template_due_date = ?3`,
    )
    .bind(userId, templateId, templateDueDate)
    .first();
  return found !== null;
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
         name = n.name, note = n.note, search = ${searchSql("n", "n.text")}, updated_at = n.now,
         statement_date = CASE WHEN n.date = m.date AND n.account_id = m.account_id
           AND n.type IN ('expense', 'transfer') THEN m.statement_date END
       FROM (SELECT ${NEW_FIELDS}) AS n
       WHERE m.user_id = ?1 AND m.id = ?2 AND ${IS_EDITABLE}
         AND ${monthIsOpen("n.date")}
         AND ${referencesAllowed({ dated: true, current: "m" })}
       RETURNING id`,
    )
    .bind(...contentValues(userId, id, movement));
  return writeAndRead(db, update, selectOne(db, userId, id));
}

/**
 * Devuelve el movimiento si sigue ahí porque es de solo lectura. Al borrarlo, su plantilla regresa a la
 * fecha que se había pagado, solo si nadie la movió después.
 */
export async function deleteMovement(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Movement | undefined> {
  const restoreDueDate = db
    .prepare(
      `UPDATE templates AS t SET next_date = m.template_due_date, updated_at = ?3
       FROM movements m
       WHERE m.user_id = ?1 AND m.id = ?2 AND ${IS_EDITABLE}
         AND t.user_id = ?1 AND t.id = m.template_id
         AND ${followsDueDateSql("t", "m.template_due_date")}`,
    )
    .bind(userId, id, Date.now());
  const remove = db
    .prepare(`DELETE FROM movements AS m WHERE m.user_id = ?1 AND m.id = ?2 AND ${IS_EDITABLE}`)
    .bind(userId, id);
  const read = selectOne(db, userId, id);
  return (await writeAndRead(db, remove, read, [restoreDueDate])).current;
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
      `SELECT ${MOVEMENT_COLUMNS} FROM movements m WHERE ${whereSql(conditions)}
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
