import type { D1Database } from "@cloudflare/workers-types";
import type { NotificationSettings, PushDevice } from "contract";
import type { Vapid } from "../../core/web-push/vapid.ts";
import { deliver } from "./deliver.ts";
import { findBubbles } from "./icon-bubble.ts";
import { testNotice } from "./notices.ts";
import {
  deviceExpired,
  deviceNotActive,
  notificationsUnavailable,
  pushFailed,
  pushServiceNotSupported,
  tooManyDevices,
} from "./notification-errors.ts";
import {
  findDevice,
  findSettings,
  saveDevice,
  type SessionRef,
} from "./notifications.repository.ts";
import { isPushService } from "./push-services.ts";

export const getSettings = async (
  db: D1Database,
  session: SessionRef,
  vapid: Vapid | undefined,
): Promise<NotificationSettings> => ({
  publicKey: vapid?.publicKey ?? null,
  ...(await findSettings(db, session)),
});

export async function activateDevice(
  db: D1Database,
  session: SessionRef,
  vapid: Vapid | undefined,
  device: PushDevice,
): Promise<void> {
  if (!vapid) throw notificationsUnavailable();
  if (!isPushService(device.endpoint)) throw pushServiceNotSupported();
  if (!(await saveDevice(db, session, device))) throw tooManyDevices();
}

/** Manda un aviso de prueba al dispositivo de esta sesión, y a ningún otro. */
export async function sendTestNotice(
  db: D1Database,
  session: SessionRef,
  vapid: Vapid | undefined,
): Promise<void> {
  if (!vapid) throw notificationsUnavailable();
  const device = await findDevice(db, session);
  if (!device) throw deviceNotActive();
  const bubbleOf = await findBubbles(db, [device], new Date());
  const notice = { ...testNotice(), bubble: bubbleOf(device) };
  const outcome = await deliver(db, vapid, device, notice);
  if (outcome === "gone") throw deviceExpired();
  if (outcome === "failed") throw pushFailed();
}
