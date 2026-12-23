import type { D1Database } from "@cloudflare/workers-types";
import {
  type Assistant,
  ASSISTANT_USE_INTERVAL_MS,
  type AssistantChange,
  type NewAssistant,
} from "contract";

/** Quién hace la petición en `/mcp`, sin importar cómo se autenticó. */
export type AssistantIdentity = Pick<Assistant, "id" | "name" | "canRecord" | "timeZone"> & {
  userId: string;
};

type AssistantRow = Omit<Assistant, "canRecord"> & { canRecord: number };

const toAssistant = (row: AssistantRow): Assistant => ({ ...row, canRecord: row.canRecord === 1 });

const SELECT_ASSISTANTS = `
  SELECT id, name, can_record AS canRecord, time_zone AS timeZone, created_at AS createdAt,
    last_used_at AS lastUsedAt, revoked_at AS revokedAt
  FROM assistants WHERE user_id = ?1`;

const selectOne = (db: D1Database, userId: string, id: string) =>
  db.prepare(`${SELECT_ASSISTANTS} AND id = ?2`).bind(userId, id);

export async function findAssistants(db: D1Database, userId: string): Promise<Assistant[]> {
  const { results } = await db
    .prepare(`${SELECT_ASSISTANTS} ORDER BY created_at DESC, id`)
    .bind(userId)
    .all<AssistantRow>();
  return results.map(toAssistant);
}

type WriteResult = { written: boolean; current: Assistant | undefined };

/** `current` es lo que quedó con ese `id`, se haya escrito o no. */
export async function insertAssistant(
  db: D1Database,
  userId: string,
  id: string,
  { name, timeZone }: NewAssistant,
  tokenHash: string,
): Promise<WriteResult> {
  const [inserted, found] = await db.batch<AssistantRow>([
    db
      .prepare(
        `INSERT INTO assistants (user_id, id, name, token_hash, can_record, time_zone, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?6)
         ON CONFLICT DO NOTHING RETURNING id`,
      )
      .bind(userId, id, name, tokenHash, timeZone, Date.now()),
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
  const [updated, found] = await db.batch<AssistantRow>([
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

/** Repetirla deja la primera fecha. */
export async function revokeAssistant(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Assistant | undefined> {
  const [, found] = await db.batch<AssistantRow>([
    db
      .prepare(
        `UPDATE assistants SET revoked_at = ?3, updated_at = ?3
         WHERE user_id = ?1 AND id = ?2 AND revoked_at IS NULL`,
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
  const row = await db
    .prepare(
      `SELECT id, name, user_id AS userId, can_record AS canRecord, time_zone AS timeZone,
         last_used_at AS lastUsedAt
       FROM assistants WHERE token_hash = ?1 AND revoked_at IS NULL`,
    )
    .bind(tokenHash)
    .first<AssistantRow & { userId: string }>();
  if (!row) return undefined;
  const { id, name, userId, canRecord, timeZone, lastUsedAt } = row;
  const now = Date.now();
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
