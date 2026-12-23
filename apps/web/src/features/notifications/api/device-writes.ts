import type { NotificationSettings, PushDevice } from "contract";
import { api, send } from "@/core/http/client";

/** Guarda este dispositivo en la sesión. Repetirlo lo deja igual. */
export const saveDevice = async (device: PushDevice): Promise<NotificationSettings> =>
  (await send(api.notifications.device.$put({ json: device }))).json();

export const removeDevice = async (): Promise<NotificationSettings> =>
  (await send(api.notifications.device.$delete())).json();
