import type { D1Database } from "@cloudflare/workers-types";
import type { PushMessage } from "contract";
import { type PushOutcome, sendPush } from "../../core/web-push/send.ts";
import type { Vapid } from "../../core/web-push/vapid.ts";
import type { Notice, NoticeContent } from "./notices.ts";
import { deleteGoneDevice, type Device } from "./notifications.repository.ts";

/**
 * El mensaje declarativo de ese aviso. `appUrl` completa la ruta, porque la tarea de cada hora no tiene petición. Sin
 * `bubble`, el JSON omite `app_badge`.
 */
const toPushMessage = (
  { title, body, url, tag }: NoticeContent,
  appUrl: string,
  bubble: number | undefined,
): PushMessage => ({
  web_push: 8030,
  app_badge: bubble,
  notification: {
    title,
    body,
    navigate: new URL(url, appUrl).href,
    tag,
    lang: "es",
    app_badge: bubble,
  },
});

/** Manda un aviso a un dispositivo y lo quita si su servicio dice que ya no existe. */
export async function deliver(
  db: D1Database,
  vapid: Vapid,
  device: Device,
  { message, ttlSeconds, urgency, bubble }: Notice,
): Promise<PushOutcome> {
  const { endpoint, p256dh, auth } = device;
  const subscription = { endpoint, p256dh, auth };
  const outcome = await sendPush(vapid, subscription, {
    payload: JSON.stringify(toPushMessage(message, vapid.subject, bubble)),
    topic: message.tag,
    ttlSeconds,
    urgency,
  });
  if (outcome === "gone") await deleteGoneDevice(db, device);
  return outcome;
}
