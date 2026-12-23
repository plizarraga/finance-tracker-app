/** Los avisos que se pueden apagar, cada uno por separado. */
export const NOTIFICATION_KINDS = [
  "templates",
  "cardPayments",
  "monthClosing",
  "assistants",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Los dispositivos con avisos que puede tener una persona. */
export const MAX_PUSH_DEVICES = 10;

/** Lo que recibe el service worker, ya descifrado. Nunca lleva montos ni notas (ADR 0013). */
export type PushMessage = {
  title: string;
  body: string;
  /** La ruta de la app que se abre al tocarlo. */
  url: string;
  /** Uno nuevo con el mismo `tag` sustituye al que siga a la vista. */
  tag: string;
};
