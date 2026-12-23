import type { NotificationSettings } from "contract";
import { PUBLIC_KEY } from "./push-browser.ts";

export type SettingsChange = Partial<Omit<NotificationSettings, "preferences">> & {
  preferences?: Partial<NotificationSettings["preferences"]>;
};

/** Lo que responde la API: con llaves, todos los avisos puestos y este dispositivo sin activar. */
export const buildSettings = ({
  preferences,
  ...change
}: SettingsChange = {}): NotificationSettings => ({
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
