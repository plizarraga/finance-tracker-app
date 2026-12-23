import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { ASSISTANT_ACTIONS } from "contract";

/*
 * El historial de los asistentes, en piezas de SQL. El cambio se guarda en el mismo `batch` que el movimiento y
 * primero que él, con todas sus condiciones; las demás sentencias solo piden que el cambio esté (`changeIsSaved`):
 * o quedan los dos o ninguno. `?1` es siempre el usuario.
 */

/** Quién escribe y con qué petición. Quien no la pasa es la persona, desde la app, y no deja historial. */
export type AssistantRequest = {
  changeId: string;
  assistantId: string;
  key: string;
  /** Lo que se pidió, en JSON. */
  request: string;
};

/** Condición: el cambio de este `batch` quedó guardado. `changeId` es el parámetro con su id, que siempre es nuevo. */
export const changeIsSaved = (changeId: string) =>
  `EXISTS (SELECT 1 FROM assistant_changes h WHERE h.user_id = ?1 AND h.id = ${changeId})`;

export const assistantOfChange = (changeId: string) =>
  `(SELECT h.assistant_id FROM assistant_changes h WHERE h.user_id = ?1 AND h.id = ${changeId})`;

/**
 * Condición: algún cambio del movimiento se deshizo después de `instant`. Deshacer regresa su `updated_at`, así que
 * por él no se nota.
 */
export const undoneAfter = (movement: string, instant: string) =>
  `EXISTS (SELECT 1 FROM assistant_changes h
    WHERE h.user_id = ?1 AND h.movement_id = ${movement} AND h.undone_at > ${instant})`;

type SnapshotSources = { template?: string; statementDate?: string };

/**
 * Los campos de `MovementSnapshot` de la fila `row`, sin cerrar el objeto. El orden es fijo y los centavos van como
 * enteros: así dos fotos iguales son el mismo texto y se comparan con `=`.
 */
const snapshotFields = (
  row: string,
  { template = row, statementDate = `${row}.statement_date` }: SnapshotSources = {},
) => `'type', ${row}.type, 'date', ${row}.date, 'cents', CAST(${row}.cents AS INTEGER),
  'accountId', ${row}.account_id, 'toAccountId', ${row}.to_account_id,
  'categoryId', ${row}.category_id, 'name', ${row}.name, 'note', ${row}.note,
  'templateId', ${template}.template_id, 'templateDueDate', ${template}.template_due_date,
  'statementDate', ${statementDate}`;

/** Cómo es el movimiento de la fila `row`, en JSON. */
export const snapshotSql = (row: string, sources?: SnapshotSources) =>
  `json_object(${snapshotFields(row, sources)})`;

/** Lo mismo con su `updated_at`, que al deshacer también regresa: la importación reconoce por él lo que se editó. */
export const previousStateSql = (row: string) =>
  `json_object(${snapshotFields(row)}, 'updatedAt', ${row}.updated_at)`;

/**
 * Guarda el cambio si la clave no se ha usado. `source` es el `FROM … WHERE` del movimiento, con la fila nueva en
 * `n`, y `values` son sus parámetros: los del cambio van después, empezando por su id.
 */
export function insertChange(
  db: D1Database,
  values: unknown[],
  { changeId, assistantId, key, request }: AssistantRequest,
  {
    action,
    source,
    before = "NULL",
    after,
  }: {
    action: (typeof ASSISTANT_ACTIONS)[number];
    source: string;
    before?: string;
    after: string;
  },
): D1PreparedStatement {
  const param = (position: number) => `?${values.length + position}`;
  return db
    .prepare(
      `INSERT INTO assistant_changes (user_id, id, assistant_id, request_key, request, action,
         movement_id, before_state, after_state, created_at)
       SELECT ?1, ${param(1)}, ${param(2)}, ${param(3)}, ${param(4)}, '${action}',
         n.id, ${before}, ${after}, n.now
       FROM ${source}
         AND NOT EXISTS (SELECT 1 FROM assistant_changes h
           WHERE h.user_id = ?1 AND h.assistant_id = ${param(2)} AND h.request_key = ${param(3)})`,
    )
    .bind(...values, changeId, assistantId, key, request);
}
