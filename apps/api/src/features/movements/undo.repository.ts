import type { D1Database } from "@cloudflare/workers-types";
import type { MovementSnapshot } from "contract";
import { type AuditActor, auditedBatch } from "../../core/audit/audit.ts";
import { snapshotSql } from "../assistants/assistant-changes.ts";
import { monthIsOpen } from "../closings/closed-months.ts";
import { MOVEMENT_AUDIT } from "./movement-audit.ts";
import { referencesAllowed } from "./movement-references.ts";
import { searchSql } from "./movement-search.ts";
import { contentValues, IS_EDITABLE, NEW_FIELDS, removalSql } from "./movements.repository.ts";

/*
 * Deshacer lo que un asistente le hizo a un movimiento. Primero se marca el cambio como deshecho, con todas las
 * condiciones; lo demás solo pide que lo haya marcado este mismo `batch`. Las dos devuelven si se deshizo.
 */

/** Quién deshace: el propio asistente o la persona. */
const undoAudit = (userId: string, movementId: string, actor: AuditActor) => ({
  userId,
  actor,
  scopes: [{ target: MOVEMENT_AUDIT, ids: [movementId], action: "undo" as const }],
});

type ChangeRef = { id: string; assistantId: string; movementId: string };

/** El movimiento sigue como lo dejó el cambio `h`. */
const IS_AS_LEFT = `${snapshotSql("m")} = h.after_state`;

/** `now`, `change` y `assistant` son parámetros; el movimiento es `?2`. */
const markUndone = (
  { now, change, assistant }: { now: string; change: string; assistant: string },
  from: string,
  when: string,
) => `UPDATE assistant_changes AS h SET undone_at = ${now}
  FROM ${from}
  WHERE h.user_id = ?1 AND h.id = ${change} AND h.assistant_id = ${assistant}
    AND h.movement_id = ?2 AND h.undone_at IS NULL
    AND m.user_id = ?1 AND m.id = ?2 AND ${IS_AS_LEFT} AND ${IS_EDITABLE} AND ${when}
  RETURNING id`;

const isMarked = (now: string, change: string) =>
  `EXISTS (SELECT 1 FROM assistant_changes h
    WHERE h.user_id = ?1 AND h.id = ${change} AND h.undone_at = ${now})`;

/** Borra lo que registró. Lo que la persona borró y restauró ya no lleva `assistant_id`: es de ella. */
export async function undoCreation(
  db: D1Database,
  userId: string,
  { id, assistantId, movementId }: ChangeRef,
  actor: AuditActor,
): Promise<boolean> {
  const values = [userId, movementId, Date.now(), id];
  const { restoreDueDate, remove } = removalSql(isMarked("?3", "?4"));
  const [marked] = await auditedBatch(db, undoAudit(userId, movementId, actor), [
    db
      .prepare(
        markUndone(
          { now: "?3", change: "?4", assistant: "?5" },
          "movements m",
          "m.assistant_id = h.assistant_id",
        ),
      )
      .bind(...values, assistantId),
    db.prepare(restoreDueDate).bind(...values),
    db.prepare(remove).bind(...values),
  ]);
  return Boolean(marked?.results.length);
}

/**
 * Regresa el movimiento a `before`. Vale aunque su cuenta o su categoría ya estén archivadas. Uno creado después
 * del cambio es el que la persona borró y restauró: es de ella.
 */
export async function undoEdit(
  db: D1Database,
  userId: string,
  { id, assistantId, movementId }: ChangeRef,
  actor: AuditActor,
  before: MovementSnapshot & { updatedAt: number },
): Promise<boolean> {
  const values = [
    ...contentValues(userId, movementId, before),
    before.updatedAt,
    before.statementDate,
    id,
  ];
  const [marked] = await auditedBatch(db, undoAudit(userId, movementId, actor), [
    db
      .prepare(
        markUndone(
          { now: "?12", change: "?15", assistant: "?16" },
          `(SELECT ${NEW_FIELDS}) AS n, movements m`,
          `m.created_at <= h.created_at AND ${monthIsOpen("n.date")} AND ${referencesAllowed({ dated: true, restore: true })}`,
        ),
      )
      .bind(...values, assistantId),
    db
      .prepare(
        `UPDATE movements AS m SET type = n.type, date = n.date, cents = n.cents,
           account_id = n.account_id, to_account_id = n.to_account_id, category_id = n.category_id,
           name = n.name, note = n.note, search = ${searchSql("n", "n.text")},
           updated_at = ?13, statement_date = ?14
         FROM (SELECT ${NEW_FIELDS}) AS n
         WHERE m.user_id = ?1 AND m.id = ?2 AND ${isMarked("?12", "?15")}`,
      )
      .bind(...values),
  ]);
  return Boolean(marked?.results.length);
}
