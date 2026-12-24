import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { Template } from "contract";
import { type AuditAction, personWriter } from "../../core/audit/audit.ts";
import { referencesAllowed } from "../movements/movement-references.ts";
import { TEMPLATE_AUDIT } from "./template-audit.ts";
import { nextDueDateSql } from "./template-schedule.ts";

/** Lo que la persona decide de una plantilla, con las tres referencias siempre presentes. */
export type TemplateContent = Omit<Template, "id" | "lastUsedAt" | "anchorDay">;

type TemplateRow = Omit<Template, "pinned"> & { pinned: number };

const toTemplate = (row: TemplateRow): Template => ({ ...row, pinned: row.pinned === 1 });

const SELECT_TEMPLATES = `
  SELECT t.id, t.type, t.name, t.cents, t.account_id AS accountId, t.to_account_id AS toAccountId,
    t.category_id AS categoryId, t.note, t.pinned, t.last_used_at AS lastUsedAt,
    t.repeat_months AS repeatMonths, t.anchor_day AS anchorDay, t.next_date AS nextDate
  FROM templates t
  WHERE t.user_id = ?1`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db.prepare(`${SELECT_TEMPLATES} AND t.id = ?2`).bind(userId, id);

/** El orden que ve la persona lo pone `sortTemplates` en la app; este solo es estable. */
export async function findTemplates(db: D1Database, userId: string): Promise<Template[]> {
  const { results } = await db
    .prepare(`${SELECT_TEMPLATES} ORDER BY t.id`)
    .bind(userId)
    .all<TemplateRow>();
  return results.map(toTemplate);
}

/** La plantilla nueva como una fila; sus parámetros los pone `contentValues`. `?14` es el día elegido. */
const NEW_ROW = `(SELECT ?2 AS id, ?3 AS type, ?4 AS name, ?5 AS cents, ?6 AS account_id,
  ?7 AS to_account_id, ?8 AS category_id, ?9 AS note, ?10 AS pinned, ?11 AS repeat_months,
  ?12 AS next_date, COALESCE(?14, CAST(substr(?12, 9) AS INTEGER)) AS anchor_day, ?13 AS now) AS n`;

const contentValues = (
  userId: string,
  id: string,
  template: TemplateContent,
  anchorDay: number | null,
) => [
  userId,
  id,
  template.type,
  template.name,
  template.cents,
  template.accountId,
  template.toAccountId,
  template.categoryId,
  template.note,
  Number(template.pinned),
  template.repeatMonths,
  template.nextDate,
  Date.now(),
  anchorDay,
];

type WriteResult = { written: boolean; current: Template | undefined };

/** Todas las escrituras son de la persona y quedan en la bitácora. */
const writeAudited = personWriter<TemplateRow>(TEMPLATE_AUDIT);

/** `current` es lo que quedó con ese `id`, se haya escrito o no. */
async function writeAndRead(
  db: D1Database,
  userId: string,
  id: string,
  write: D1PreparedStatement,
  action?: AuditAction,
): Promise<WriteResult> {
  const [written, found] = await writeAudited(
    db,
    userId,
    id,
    [write, selectOne(db, userId, id)],
    action,
  );
  const row = found?.results[0];
  return { written: Boolean(written?.results.length), current: row && toTemplate(row) };
}

/** Lo que solo se manda para dejarla como estaba. Sin `anchorDay`, el día elegido sale de la fecha. */
export type RestoredFields = { restore: boolean; lastUsedAt: number | null };

export function insertTemplate(
  db: D1Database,
  userId: string,
  id: string,
  template: TemplateContent,
  anchorDay: number | null,
  { restore, lastUsedAt }: RestoredFields,
): Promise<WriteResult> {
  const insert = db
    .prepare(
      `INSERT INTO templates (user_id, id, type, name, cents, account_id, to_account_id, category_id,
         note, pinned, repeat_months, next_date, anchor_day, last_used_at, created_at, updated_at)
       SELECT ?1, n.id, n.type, n.name, n.cents, n.account_id, n.to_account_id, n.category_id,
         n.note, n.pinned, n.repeat_months, n.next_date, n.anchor_day, ?15, n.now, n.now
       FROM ${NEW_ROW}
       WHERE ${referencesAllowed({ dated: false, restore })}
       ON CONFLICT (user_id, id) DO NOTHING RETURNING id`,
    )
    .bind(...contentValues(userId, id, template, anchorDay), lastUsedAt);
  return writeAndRead(db, userId, id, insert);
}

/** Sin `anchorDay`, solo cambia con la fecha: un 28 de febrero que viene de un 31 lo conserva. */
export function updateTemplate(
  db: D1Database,
  userId: string,
  id: string,
  template: TemplateContent,
  anchorDay: number | null,
): Promise<WriteResult> {
  const update = db
    .prepare(
      `UPDATE templates AS t SET type = n.type, name = n.name, cents = n.cents,
         account_id = n.account_id, to_account_id = n.to_account_id, category_id = n.category_id,
         note = n.note, pinned = n.pinned, repeat_months = n.repeat_months, next_date = n.next_date,
         anchor_day = CASE WHEN ?14 IS NULL AND n.next_date IS t.next_date
           THEN t.anchor_day ELSE n.anchor_day END,
         updated_at = n.now
       FROM ${NEW_ROW}
       WHERE t.user_id = ?1 AND t.id = ?2 AND ${referencesAllowed({ dated: false, current: "t" })}
       RETURNING id`,
    )
    .bind(...contentValues(userId, id, template, anchorDay));
  return writeAndRead(db, userId, id, update);
}

/** Avanza solo si `dueDate` sigue siendo la siguiente. */
export function advanceTemplate(
  db: D1Database,
  userId: string,
  id: string,
  dueDate: string,
): Promise<WriteResult> {
  const advance = db
    .prepare(
      `UPDATE templates AS t SET next_date = ${nextDueDateSql("t", "t.next_date")}, updated_at = ?4
       WHERE t.user_id = ?1 AND t.id = ?2 AND t.next_date = ?3
       RETURNING id`,
    )
    .bind(userId, id, dueDate, Date.now());
  return writeAndRead(db, userId, id, advance, "skip");
}

/** Borrar lo que ya no existe no es error. */
export async function deleteTemplate(db: D1Database, userId: string, id: string): Promise<void> {
  const remove = db
    .prepare("DELETE FROM templates AS t WHERE t.user_id = ?1 AND t.id = ?2")
    .bind(userId, id);
  await writeAndRead(db, userId, id, remove);
}
