import type { D1Database } from "@cloudflare/workers-types";
import type { Vapid } from "../../core/web-push/vapid.ts";
import type { AssistantIdentity } from "../assistants/assistants.repository.ts";
import { deliver } from "./deliver.ts";
import { assistantNotice, type AssistantNoticeAction } from "./notices.ts";
import { findAssistantDevices } from "./notifications.repository.ts";

/**
 * Le avisa a la persona, en todos sus dispositivos, que un asistente cambió algo. Nunca lanza: lo que pidió el
 * asistente ya está guardado.
 */
export async function notifyAssistantChange(
  db: D1Database,
  vapid: Vapid,
  { id, name, userId }: AssistantIdentity,
  action: AssistantNoticeAction,
): Promise<void> {
  try {
    const devices = await findAssistantDevices(db, userId, new Date());
    const notice = assistantNotice({ id, name }, action);
    await Promise.all(devices.map((device) => deliver(db, vapid, device, notice)));
  } catch (error) {
    const reason = error instanceof Error ? error.name : "Error";
    console.error("No se avisó de lo que hizo un asistente", { reason });
  }
}
