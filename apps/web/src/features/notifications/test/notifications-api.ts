import {
  type NotificationSettings,
  type PushDevice,
  pushDeviceSchema,
  updateNotificationPreferencesSchema,
} from "contract";
import type { Handler } from "@/test/stub-api";
import { PUBLIC_KEY } from "./push-browser.ts";

type Change = Partial<Omit<NotificationSettings, "preferences">> & {
  preferences?: Partial<NotificationSettings["preferences"]>;
};

/** Lo que responde la API: con llaves, todos los avisos puestos y este dispositivo sin activar. */
export const buildSettings = ({ preferences, ...change }: Change = {}): NotificationSettings => ({
  publicKey: PUBLIC_KEY,
  deviceActive: false,
  ...change,
  preferences: {
    templates: true,
    cardPayments: true,
    monthClosing: true,
    assistants: true,
    ...preferences,
  },
});

/**
 * La API de avisos con memoria, para `stubApi`. `devices` son los que se mandaron a guardar; las rutas se
 * cambian en la prueba para que fallen.
 */
export function notificationsApi(change?: Change) {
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
