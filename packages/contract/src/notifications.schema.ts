import { z } from "zod";
import { isTimeZone } from "./assistants.ts";

/** `Intl` también acepta un desfase como «+05:00», que no sigue los cambios de horario del lugar. */
const isPlace = (timeZone: string) => /^[A-Za-z]/.test(timeZone);

/**
 * Lo que da `PushSubscription.toJSON()`, sin `expirationTime`, y la zona del dispositivo. Las llaves tienen largo
 * fijo: un punto P-256 sin comprimir (65 bytes, que en base64url empieza con «B») y 16 bytes.
 */
export const pushDeviceSchema = z.strictObject({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.strictObject({
    p256dh: z.string().regex(/^B[\w-]{86}$/),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
  timeZone: z.string().max(60).refine(isTimeZone).refine(isPlace),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

/** Qué avisos quiere la persona, en todos sus dispositivos. */
export const notificationPreferencesSchema = z.strictObject({
  templates: z.boolean(),
  cardPayments: z.boolean(),
  monthClosing: z.boolean(),
  assistants: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

/** Cambia solo lo que venga. */
export const updateNotificationPreferencesSchema = notificationPreferencesSchema.partial();
export type NotificationPreferencesChange = z.infer<typeof updateNotificationPreferencesSchema>;

export const notificationSettingsSchema = z.strictObject({
  /** La llave con que el navegador se suscribe. `null` si este ambiente no tiene avisos. */
  publicKey: z.string().nullable(),
  /** Esta sesión tiene un dispositivo con avisos. Se pierde al salir y al cambiar la contraseña. */
  deviceActive: z.boolean(),
  preferences: notificationPreferencesSchema,
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;
