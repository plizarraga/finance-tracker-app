import {
  type NotificationSettings,
  type PushDevice,
  pushDeviceSchema,
  updateNotificationPreferencesSchema,
} from "contract";
import type { Handler } from "@/test/stub-api";
import { buildSettings, type SettingsChange } from "./notification-settings.factory.ts";

/**
 * La API de avisos con memoria, para `stubApi`. `devices` son los que se mandaron a guardar; las rutas se
 * cambian en la prueba para que fallen.
 */
export function notificationsApi(change?: SettingsChange) {
  const state = { settings: buildSettings(change), devices: [] as PushDevice[] };
  const update = (next: Partial<NotificationSettings>) =>
    (state.settings = { ...state.settings, ...next });
  const handlers: Record<string, Handler> = {
    "/notifications": () => state.settings,
    "PUT /notifications/device": (_query, body) => {
      state.devices.push(pushDeviceSchema.parse(body));
      return update({ deviceActive: true });
    },
    "DELETE /notifications/device": () => update({ deviceActive: false }),
    "PATCH /notifications/preferences": (_query, body) =>
      update({
        preferences: {
          ...state.settings.preferences,
          ...(updateNotificationPreferencesSchema.parse(body) as Partial<
            NotificationSettings["preferences"]
          >),
        },
      }),
    "POST /notifications/test": () => undefined,
  };
  return { state, handlers };
}
