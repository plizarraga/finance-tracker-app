import type { D1Database } from "@cloudflare/workers-types";
import type { Movement, MovementSnapshot } from "contract";
import type { AuditActor } from "../../core/audit/audit.ts";
import { findMovement } from "../movements/movements.repository.ts";
import { readOnlyReason, rejectionOf } from "../movements/movements.service.ts";
import { undoCreation, undoEdit } from "../movements/undo.repository.ts";
import type { AssistantRequest } from "./assistant-changes.ts";
import { findChange, findChangeByKey, type StoredChange } from "./assistant-changes.repository.ts";
import {
  changedMovementGone,
  changeNotFound,
  changeWasUndone,
  movementChangedLater,
  requestKeyUsed,
} from "./assistant-errors.ts";
import type { AssistantIdentity } from "./assistants.repository.ts";

/** Lo que pidió el asistente, tal cual: sin resolver la fecha que omitió ni lo que sale de una plantilla. */
export type Asked = { tool: string; date?: string | undefined } & Record<string, unknown>;

type Recorded = {
  changeId: string;
  movementId: string;
  movement: MovementSnapshot;
  /** Ya se había guardado con esa clave. */
  repeated: boolean;
  /** `false` si la persona lo borró después. */
  exists: boolean;
};

/**
 * Hace `write` una sola vez por clave. Se busca la clave antes de escribir, porque una repetición no debe volver a
 * pasar por las reglas: su mes pudo cerrarse y su plantilla avanzar.
 */
export async function recordOnce(
  db: D1Database,
  { id: assistantId, userId }: AssistantIdentity,
  { key, asked, today }: { key: string; asked: Asked; today: string },
  write: (request: AssistantRequest) => Promise<Movement>,
): Promise<Recorded> {
  const repeat = async (change: StoredChange): Promise<Recorded> => {
    if (!isSameRequest(change, asked, today)) throw requestKeyUsed();
    if (change.undoneAt !== null) throw changeWasUndone();
    const current = await findMovement(db, userId, change.movementId);
    return {
      changeId: change.id,
      movementId: change.movementId,
      movement: current ?? change.after,
      repeated: true,
      exists: current !== null,
    };
  };

  const saved = await findChangeByKey(db, userId, assistantId, key);
  if (saved) return repeat(saved);
  const changeId = crypto.randomUUID();
  try {
    const movement = await write({ changeId, assistantId, key, request: toRequest(asked) });
    return { changeId, movementId: movement.id, movement, repeated: false, exists: true };
  } catch (error) {
    // Otra petición con la misma clave pudo ganar mientras tanto.
    const winner = await findChangeByKey(db, userId, assistantId, key);
    if (winner) return repeat(winner);
    throw error;
  }
}

/** Con las claves en orden: dos peticiones iguales son el mismo texto. */
const toRequest = ({ date, ...rest }: Asked) =>
  JSON.stringify({
    ...Object.fromEntries(Object.entries(rest).toSorted(([a], [b]) => (a < b ? -1 : 1))),
    date: date ?? null,
  });

/**
 * Un alta sin fecha es «hoy», y el reintento puede llegar al día siguiente: vale la misma omisión o la fecha que
 * de verdad se guardó.
 */
function isSameRequest({ request, action, after }: StoredChange, asked: Asked, today: string) {
  if (request === toRequest(asked)) return true;
  const { date: _date, ...rest } = JSON.parse(request) as Asked;
  return (
    action === "create" &&
    toRequest(rest as Asked) === toRequest({ ...asked, date: undefined }) &&
    (asked.date ?? today) === after.date
  );
}

type Undone = { change: StoredChange; alreadyUndone: boolean };

/**
 * Revierte un cambio de este asistente, si el movimiento sigue como lo dejó. Repetirlo no hace nada. Lo piden él
 * mismo o la persona, que también puede con uno desconectado: `actor` dice quién.
 */
export async function undoChange(
  db: D1Database,
  { id: assistantId, userId }: Pick<AssistantIdentity, "id" | "userId">,
  changeId: string,
  actor: AuditActor,
): Promise<Undone> {
  const change = await findChange(db, userId, assistantId, changeId);
  if (!change) throw changeNotFound();
  if (change.undoneAt !== null) return { change, alreadyUndone: true };
  const undone = change.before
    ? await undoEdit(db, userId, change, actor, change.before)
    : await undoCreation(db, userId, change, actor);
  if (undone) return { change, alreadyUndone: false };

  const current = await findChange(db, userId, assistantId, changeId);
  if (current && current.undoneAt !== null) return { change: current, alreadyUndone: true };
  throw await undoRejection(db, userId, change);
}

/** La base ya se negó a deshacerlo; aquí solo se averigua qué decir. */
async function undoRejection(db: D1Database, userId: string, change: StoredChange): Promise<Error> {
  const current = await findMovement(db, userId, change.movementId);
  if (!current) return changedMovementGone();
  if (!isAsLeft(current, change.after)) return movementChangedLater();
  if (change.before && current.createdAt <= change.createdAt) {
    return rejectionOf(db, userId, change.before, { current, restore: true });
  }
  // Si nada lo frena, es que la persona lo borró y lo restauró: ya es de ella.
  return (await readOnlyReason(db, userId, current)) ?? movementChangedLater();
}

const isAsLeft = (movement: Movement, left: MovementSnapshot) =>
  (Object.keys(left) as (keyof MovementSnapshot)[]).every((key) => movement[key] === left[key]);
