import type { D1Database } from "@cloudflare/workers-types";
import type { Vapid } from "../../core/web-push/vapid.ts";
import type { AssistantIdentity } from "../assistants/assistants.repository.ts";
import { deliver } from "./deliver.ts";
import { findBubbles } from "./icon-bubble.ts";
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
    const now = new Date();
    const devices = await findAssistantDevices(db, userId, now);
    const bubbleOf = await findBubbles(db, devices, now);
    const notice = assistantNotice({ id, name }, action);
    await Promise.all(
      devices.map((device) => deliver(db, vapid, device, { ...notice, bubble: bubbleOf(device) })),
    );
  } catch (error) {
    // Solo el nombre: el mensaje de un error puede traer la dirección del dispositivo o datos de la consulta.
    const reason = error instanceof Error ? error.name : "Error";
    console.error("No se avisó de lo que hizo un asistente", { reason });
  }
}
