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

/**
 * El mensaje que viaja, ya descifrado: un push declarativo. El navegador que lo entiende enseña el aviso y abre su
 * dirección él mismo; en los demás lo hace el service worker. Nunca lleva montos ni notas (ADR 0013).
 */
export type PushMessage = {
  /** Con este número lo reconoce el navegador. */
  web_push: 8030;
  /**
   * La burbuja del ícono: cuántas plantillas tocan, con cero para borrarla. Va dos veces porque las fuentes no
   * coinciden: el código de WebKit la lee aquí y su documentación la pone dentro de `notification`. Siempre un entero
   * de cero en adelante, o nada: con otro valor WebKit rechaza el mensaje entero, y el aviso no saldría.
   */
  app_badge?: number | undefined;
  notification: {
    title: string;
    body: string;
    /** La dirección completa que se abre al tocarlo. */
    navigate: string;
    /** Uno nuevo con el mismo `tag` sustituye al que siga a la vista. */
    tag: string;
    lang: "es";
    /** La misma de arriba. */
    app_badge?: number | undefined;
  };
};
