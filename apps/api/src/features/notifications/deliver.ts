import type { D1Database } from "@cloudflare/workers-types";
import { type PushOutcome, sendPush } from "../../core/web-push/send.ts";
import type { Vapid } from "../../core/web-push/vapid.ts";
import type { Notice } from "./notices.ts";
import { deleteGoneDevice, type Device } from "./notifications.repository.ts";

/** Manda un aviso a un dispositivo y lo quita si su servicio dice que ya no existe. */
export async function deliver(
  db: D1Database,
  vapid: Vapid,
  device: Device,
  { message, ttlSeconds, urgency }: Notice,
): Promise<PushOutcome> {
  const { endpoint, p256dh, auth } = device;
  const subscription = { endpoint, p256dh, auth };
  const outcome = await sendPush(vapid, subscription, {
    payload: JSON.stringify(message),
    topic: message.tag,
    ttlSeconds,
    urgency,
  });
  if (outcome === "gone") await deleteGoneDevice(db, device);
  return outcome;
}
