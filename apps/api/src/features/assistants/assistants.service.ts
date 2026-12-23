import type { D1Database } from "@cloudflare/workers-types";
import type { Assistant, AssistantChange, CreatedAssistant, NewAssistant } from "contract";
import { changedMeanwhile, idAlreadyUsed } from "../../core/errors/api-error.ts";
import { assistantNotFound, assistantRevoked } from "./assistant-errors.ts";
import { createToken, hashToken } from "./assistant-token.ts";
import {
  insertAssistant,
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
  if (!current) throw changedMeanwhile();
  if (written) return { created: true, assistant: current, token };
  if (current.name !== input.name || current.timeZone !== input.timeZone) throw idAlreadyUsed();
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
