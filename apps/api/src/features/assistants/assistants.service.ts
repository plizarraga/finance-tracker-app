import type { D1Database } from "@cloudflare/workers-types";
import type {
  Assistant,
  AssistantChange,
  ChangeToken,
  CreatedAssistant,
  NewAssistant,
} from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import {
  assistantConnected,
  assistantNotFound,
  assistantRevoked,
  tokenAlreadyChanged,
} from "./assistant-errors.ts";
import { createToken, hashToken } from "./assistant-token.ts";
import {
  deleteAssistant,
  insertAssistant,
  replaceToken,
  revokeAssistant as saveRevoked,
  updateAssistant,
} from "./assistants.repository.ts";

/** `created` es `false`, y no hay token que mostrar, si ya existía con el mismo `id` y los mismos datos. */
export async function createAssistant(
  db: D1Database,
  userId: string,
  { id = crypto.randomUUID(), ...input }: NewAssistant,
): Promise<{ created: boolean } & CreatedAssistant> {
  const token = createToken();
  const { written, current } = await insertAssistant(db, userId, id, input, await hashToken(token));
  // Ese `id` fue de uno que ya se eliminó.
  if (!current) throw idAlreadyUsed();
  if (written) return { created: true, assistant: current, token };
  const isSame =
    current.name === input.name &&
    current.timeZone === input.timeZone &&
    current.expiresInDays === input.expiresInDays;
  if (!isSame) throw idAlreadyUsed();
  return { created: false, assistant: current, token: null };
}

export async function editAssistant(
  db: D1Database,
  userId: string,
  id: string,
  change: AssistantChange,
): Promise<Assistant> {
  const { written, current } = await updateAssistant(db, userId, id, change);
  if (!current) throw assistantNotFound();
  if (!written) throw assistantRevoked();
  return current;
}

/** Da un token nuevo, que se ve solo en esta respuesta. El de antes deja de servir en la siguiente petición. */
export async function changeToken(
  db: D1Database,
  userId: string,
  id: string,
  change: ChangeToken,
): Promise<CreatedAssistant & { token: string }> {
  const token = createToken();
  const { written, current } = await replaceToken(db, userId, id, change, await hashToken(token));
  if (!current) throw assistantNotFound();
  if (written) return { assistant: current, token };
  throw current.revokedAt === null ? tokenAlreadyChanged() : assistantRevoked();
}

/** No se puede regresar: para volver a conectarlo se crea otro. */
export async function revokeAssistant(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Assistant> {
  const revoked = await saveRevoked(db, userId, id);
  if (!revoked) throw assistantNotFound();
  return revoked;
}

/** Eliminar uno que ya no está no es error. */
export async function removeAssistant(db: D1Database, userId: string, id: string): Promise<void> {
  if (await deleteAssistant(db, userId, id)) throw assistantConnected();
}
