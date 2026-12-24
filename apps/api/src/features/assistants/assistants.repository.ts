import type { D1Database } from "@cloudflare/workers-types";
import {
  type Assistant,
  ASSISTANT_USE_INTERVAL_MS,
  type AssistantChange,
  type ChangeToken,
  type NewAssistant,
  type TokenTerm,
} from "contract";
import { personWriter } from "../../core/audit/audit.ts";
import { ASSISTANT_AUDIT } from "./assistant-audit.ts";

/** Quién hace la petición en `/mcp`, sin importar cómo se autenticó. */
export type AssistantIdentity = Pick<Assistant, "id" | "name" | "canRecord" | "timeZone"> & {
  userId: string;
};

type AssistantRow = Omit<Assistant, "canRecord"> & { canRecord: number };

const toAssistant = (row: AssistantRow): Assistant => ({ ...row, canRecord: row.canRecord === 1 });

const SELECT_ASSISTANTS = `
  SELECT id, name, can_record AS canRecord, time_zone AS timeZone, created_at AS createdAt,
    last_used_at AS lastUsedAt, token_version AS tokenVersion, expires_in_days AS expiresInDays,
    expires_at AS expiresAt, revoked_at AS revokedAt
  FROM assistants WHERE user_id = ?1 AND deleted_at IS NULL`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db.prepare(`${SELECT_ASSISTANTS} AND id = ?2`).bind(userId, id);

export async function findAssistants(db: D1Database, userId: string): Promise<Assistant[]> {
  const { results } = await db
    .prepare(`${SELECT_ASSISTANTS} ORDER BY created_at DESC, id`)
    .bind(userId)
    .all<AssistantRow>();
  return results.map(toAssistant);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const expiryOf = (now: number, term: TokenTerm) => term && now + term * DAY_MS;

/** Todas las escrituras son de la persona y quedan en la bitácora. */
const writeAudited = personWriter<AssistantRow>(ASSISTANT_AUDIT);

type WriteResult = { written: boolean; current: Assistant | undefined };

/** `current` es lo que quedó con ese `id`, se haya escrito o no. Falta si no existe o se eliminó. */
export async function insertAssistant(
  db: D1Database,
  userId: string,
  id: string,
  { name, timeZone, expiresInDays }: NewAssistant,
  tokenHash: string,
): Promise<WriteResult> {
  const now = Date.now();
  const [inserted, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `INSERT INTO assistants (user_id, id, name, token_hash, can_record, time_zone,
           expires_in_days, expires_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?8, ?8)
         ON CONFLICT DO NOTHING RETURNING id`,
      )
      .bind(
        userId,
        id,
        name,
        tokenHash,
        timeZone,
        expiresInDays,
        expiryOf(now, expiresInDays),
        now,
      ),
    selectOne(db, userId, id),
  ]);
  return result(inserted, found);
}

/** Cambia solo lo que venga en `change`. No escribe si está desconectado. */
export async function updateAssistant(
  db: D1Database,
  userId: string,
  id: string,
  { name, canRecord }: AssistantChange,
): Promise<WriteResult> {
  const [updated, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `UPDATE assistants SET name = COALESCE(?3, name), can_record = COALESCE(?4, can_record),
           updated_at = ?5
         WHERE user_id = ?1 AND id = ?2 AND revoked_at IS NULL RETURNING id`,
      )
      .bind(
        userId,
        id,
        name ?? null,
        canRecord === undefined ? null : Number(canRecord),
        Date.now(),
      ),
    selectOne(db, userId, id),
  ]);
  return result(updated, found);
}

/**
 * Pone la huella de otro token, y la de antes deja de existir. Solo escribe si el que se reemplaza sigue siendo el
 * vigente: de dos cambios a la vez entra uno, y el otro no recibe un token que ya no sirve.
 */
export async function replaceToken(
  db: D1Database,
  userId: string,
  id: string,
  { tokenVersion, expiresInDays }: ChangeToken,
  tokenHash: string,
): Promise<WriteResult> {
  const now = Date.now();
  const [updated, found] = await writeAudited(
    db,
    userId,
    id,
    [
      db
        .prepare(
          `UPDATE assistants SET token_hash = ?4, token_version = token_version + 1,
           expires_in_days = ?5, expires_at = ?6, updated_at = ?7
         WHERE user_id = ?1 AND id = ?2 AND token_version = ?3 AND revoked_at IS NULL
         RETURNING id`,
        )
        .bind(
          userId,
          id,
          tokenVersion,
          tokenHash,
          expiresInDays,
          expiryOf(now, expiresInDays),
          now,
        ),
      selectOne(db, userId, id),
    ],
    "change_token",
  );
  return result(updated, found);
}

/** Repetirla deja la primera fecha. */
export async function revokeAssistant(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Assistant | undefined> {
  const [, found] = await writeAudited(
    db,
    userId,
    id,
    [
      db
        .prepare(
          `UPDATE assistants SET revoked_at = ?3, updated_at = ?3
         WHERE user_id = ?1 AND id = ?2 AND revoked_at IS NULL`,
        )
        .bind(userId, id, Date.now()),
      selectOne(db, userId, id),
    ],
    "disconnect",
  );
  return result(undefined, found).current;
}

/** Marca como eliminado uno ya desconectado. Devuelve el que siga ahí: si hay, no se pudo. */
export async function deleteAssistant(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Assistant | undefined> {
  const [, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `UPDATE assistants SET deleted_at = ?3, updated_at = ?3
         WHERE user_id = ?1 AND id = ?2 AND revoked_at IS NOT NULL AND deleted_at IS NULL`,
      )
      .bind(userId, id, Date.now()),
    selectOne(db, userId, id),
  ]);
  return result(undefined, found).current;
}

/** El asistente de un token vigente. Guarda que se usó, a lo más una vez por hora. */
export async function identifyAssistant(
  db: D1Database,
  tokenHash: string,
): Promise<AssistantIdentity | undefined> {
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT id, name, user_id AS userId, can_record AS canRecord, time_zone AS timeZone,
         last_used_at AS lastUsedAt
       FROM assistants WHERE token_hash = ?1 AND revoked_at IS NULL AND deleted_at IS NULL
         AND (expires_at IS NULL OR expires_at > ?2)`,
    )
    .bind(tokenHash, now)
    .first<AssistantRow & { userId: string }>();
  if (!row) return undefined;
  const { id, name, userId, canRecord, timeZone, lastUsedAt } = row;
  // Sin bitácora: cambia solo, con el uso, y nadie lo edita (ADR 0014).
  if (lastUsedAt === null || lastUsedAt <= now - ASSISTANT_USE_INTERVAL_MS) {
    await db
      .prepare("UPDATE assistants SET last_used_at = ?3 WHERE user_id = ?1 AND id = ?2")
      .bind(userId, id, now)
      .run();
  }
  return { id, name, userId, canRecord: canRecord === 1, timeZone };
}

function result(
  written: { results: unknown[] } | undefined,
  found: { results: AssistantRow[] } | undefined,
): WriteResult {
  const row = found?.results[0];
  return { written: Boolean(written?.results.length), current: row && toAssistant(row) };
}
