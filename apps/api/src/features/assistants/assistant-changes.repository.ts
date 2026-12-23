import type { D1Database } from "@cloudflare/workers-types";
import type {
  AssistantChangePage,
  AssistantChangesQuery,
  AssistantMovementChange,
  MovementSnapshot,
} from "contract";

/** Un cambio con lo que solo le sirve a la API: qué se pidió y el `updatedAt` que el movimiento tenía antes. */
export type StoredChange = Omit<AssistantMovementChange, "before"> & {
  request: string;
  before: (MovementSnapshot & { updatedAt: number }) | null;
};

type ChangeRow = Omit<StoredChange, "before" | "after"> & { before: string | null; after: string };

const toChange = ({ before, after, ...row }: ChangeRow): StoredChange => ({
  ...row,
  before: before === null ? null : (JSON.parse(before) as StoredChange["before"]),
  after: JSON.parse(after) as MovementSnapshot,
});

const SELECT_CHANGES = `
  SELECT h.id, h.assistant_id AS assistantId, a.name AS assistantName, h.action, h.request,
    h.movement_id AS movementId, h.before_state AS before, h.after_state AS after,
    h.created_at AS createdAt, h.undone_at AS undoneAt
  FROM assistant_changes h
  JOIN assistants a ON a.user_id = h.user_id AND a.id = h.assistant_id
  WHERE h.user_id = ?1`;

/** El cambio de ese asistente. El de otro no se encuentra. */
export async function findChange(
  db: D1Database,
  userId: string,
  assistantId: string,
  id: string,
): Promise<StoredChange | undefined> {
  const row = await db
    .prepare(`${SELECT_CHANGES} AND h.id = ?2 AND h.assistant_id = ?3`)
    .bind(userId, id, assistantId)
    .first<ChangeRow>();
  return row ? toChange(row) : undefined;
}

export async function findChangeByKey(
  db: D1Database,
  userId: string,
  assistantId: string,
  key: string,
): Promise<StoredChange | undefined> {
  const row = await db
    .prepare(`${SELECT_CHANGES} AND h.assistant_id = ?2 AND h.request_key = ?3`)
    .bind(userId, assistantId, key)
    .first<ChangeRow>();
  return row ? toChange(row) : undefined;
}

/** Lo que hicieron los asistentes de la persona, o solo uno, del más reciente al más viejo. */
export async function findChanges(
  db: D1Database,
  userId: string,
  { assistantId, cursor, limit }: AssistantChangesQuery,
): Promise<AssistantChangePage> {
  const [createdAt, id] = cursor?.split(",") ?? [];
  const { results } = await db
    .prepare(
      `${SELECT_CHANGES} ${assistantId ? "AND h.assistant_id = ?" : ""}
       ${cursor ? "AND (h.created_at, h.id) < (?, ?)" : ""}
       ORDER BY h.created_at DESC, h.id DESC LIMIT ?`,
    )
    .bind(
      userId,
      ...(assistantId ? [assistantId] : []),
      ...(cursor ? [Number(createdAt), id] : []),
      limit + 1,
    )
    .all<ChangeRow>();
  const page = results.slice(0, limit).map(toChange);
  const last = results.length > limit ? page.at(-1) : undefined;
  return {
    changes: page.map(({ request: _request, before, ...change }) => ({
      ...change,
      before: before && withoutUpdatedAt(before),
    })),
    nextCursor: last ? `${last.createdAt},${last.id}` : null,
  };
}

const withoutUpdatedAt = ({
  updatedAt: _updatedAt,
  ...snapshot
}: NonNullable<StoredChange["before"]>): MovementSnapshot => snapshot;
