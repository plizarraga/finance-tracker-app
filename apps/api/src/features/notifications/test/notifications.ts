import {
  type NotificationPreferencesChange,
  type NotificationSettings,
  notificationSettingsSchema,
  type PushDevice,
} from "contract";
import type { TestClient } from "../../../test/client.ts";

/** Las preferencias de quien no ha apagado nada. */
export const ALL_ON = {
  templates: true,
  cardPayments: true,
  monthClosing: true,
  assistants: true,
};

/** Los avisos de una persona en una de sus sesiones, por la API. */
export function createNotifications({ call }: Pick<TestClient, "call">) {
  const activate = (device: PushDevice) =>
    call<NotificationSettings>("PUT", "/notifications/device", device);
  return {
    get: async () => notificationSettingsSchema.parse((await call("GET", "/notifications")).body),
    activate,
    /** Activa los avisos y lanza si no se pudo: la prueba parte de ahí. */
    prepareActive: async (device: PushDevice) => {
      const { status } = await activate(device);
      if (status !== 200) throw new Error(`No se activaron los avisos de prueba: ${status}`);
    },
    deactivate: () => call<NotificationSettings>("DELETE", "/notifications/device"),
    prefer: (change: NotificationPreferencesChange) =>
      call<NotificationSettings>("PATCH", "/notifications/preferences", change),
    sendTest: () => call("POST", "/notifications/test"),
  };
}
