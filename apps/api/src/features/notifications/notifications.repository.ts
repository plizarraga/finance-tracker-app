import type { D1Database } from "@cloudflare/workers-types";
import {
  MAX_PUSH_DEVICES,
  type NotificationPreferences,
  type NotificationPreferencesChange,
  type NotificationSettings,
  type PushDevice,
} from "contract";
import type { PushSubscription } from "../../core/web-push/send.ts";

/** Quién pide, y desde qué sesión: el dispositivo es de la sesión, no de la persona. */
export type SessionRef = { userId: string; sessionId: string };

export type Device = PushSubscription & SessionRef;

export const DEVICE_COLUMNS =
  "d.session_id AS sessionId, d.user_id AS userId, d.endpoint, d.p256dh, d.auth";

/** Las preferencias `p`; quien no ha cambiado ninguna no tiene fila, y quiere todos. */
export const PREFERENCE_COLUMNS = `COALESCE(p.templates, 1) AS templates,
  COALESCE(p.card_payments, 1) AS cardPayments, COALESCE(p.month_closing, 1) AS monthClosing,
  COALESCE(p.assistants, 1) AS assistants`;

/** Lo que hace falta para la burbuja del ícono: el día de su zona, y si quiere el aviso de plantillas. */
export type BubbleDevice = Device & { timeZone: string; templates: number };

const BUBBLE_DEVICE_COLUMNS = `${DEVICE_COLUMNS}, d.time_zone AS timeZone,
  COALESCE(p.templates, 1) AS templates`;

type SettingsRow = Record<keyof NotificationPreferences | "deviceActive", number>;

export async function findSettings(
  db: D1Database,
  { userId, sessionId }: SessionRef,
): Promise<Pick<NotificationSettings, "deviceActive" | "preferences">> {
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM push_devices WHERE session_id = ?2 AND user_id = ?1) AS deviceActive,
         ${PREFERENCE_COLUMNS}
       FROM user u LEFT JOIN notification_preferences p ON p.user_id = u.id
       WHERE u.id = ?1`,
    )
    .bind(userId, sessionId)
    .first<SettingsRow>();
  const isOn = (key: keyof SettingsRow) => row?.[key] === 1;
  return {
    deviceActive: isOn("deviceActive"),
    preferences: {
      templates: isOn("templates"),
      cardPayments: isOn("cardPayments"),
      monthClosing: isOn("monthClosing"),
      assistants: isOn("assistants"),
    },
  };
}

/** Cambia solo lo que venga en `change`. */
export async function savePreferences(
  db: D1Database,
  userId: string,
  change: NotificationPreferencesChange,
): Promise<void> {
  const flag = (value: boolean | undefined) => (value === undefined ? null : Number(value));
  await db
    .prepare(
      `INSERT INTO notification_preferences (user_id, templates, card_payments, month_closing, assistants,
         created_at, updated_at)
       VALUES (?1, COALESCE(?2, 1), COALESCE(?3, 1), COALESCE(?4, 1), COALESCE(?5, 1), ?6, ?6)
       ON CONFLICT (user_id) DO UPDATE SET
         templates = COALESCE(?2, templates), card_payments = COALESCE(?3, card_payments),
         month_closing = COALESCE(?4, month_closing), assistants = COALESCE(?5, assistants),
         updated_at = excluded.updated_at`,
    )
    .bind(
      userId,
      flag(change.templates),
      flag(change.cardPayments),
      flag(change.monthClosing),
      flag(change.assistants),
      Date.now(),
    )
    .run();
}

/** La persona `?2` tiene lugar para esta sesión `?1`, sin contar la que ya usaba esa dirección `?3`. */
const HAS_ROOM = `(SELECT COUNT(*) FROM push_devices
  WHERE user_id = ?2 AND session_id <> ?1 AND endpoint <> ?3) < ?4`;

/**
 * Guarda o renueva el dispositivo de la sesión; `false`, sin cambiar nada, si la persona ya tiene el tope. Quita
 * antes esa dirección de cualquier otra sesión, también de otra persona: es el mismo navegador, y ahora entró esta.
 */
export async function saveDevice(
  db: D1Database,
  { userId, sessionId }: SessionRef,
  { endpoint, keys, timeZone }: PushDevice,
): Promise<boolean> {
  const [, saved] = await db.batch([
    db
      .prepare(`DELETE FROM push_devices WHERE endpoint = ?3 AND session_id <> ?1 AND ${HAS_ROOM}`)
      .bind(sessionId, userId, endpoint, MAX_PUSH_DEVICES),
    db
      .prepare(
        `INSERT INTO push_devices (session_id, user_id, endpoint, p256dh, auth, time_zone, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?5, ?6, ?7, ?8, ?8 WHERE ${HAS_ROOM}
         ON CONFLICT (session_id) DO UPDATE SET endpoint = ?3, p256dh = ?5, auth = ?6, time_zone = ?7,
           updated_at = ?8
         RETURNING session_id`,
      )
      .bind(
        sessionId,
        userId,
        endpoint,
        MAX_PUSH_DEVICES,
        keys.p256dh,
        keys.auth,
        timeZone,
        Date.now(),
      ),
  ]);
  return Boolean(saved?.results.length);
}

export const findDevice = (db: D1Database, { userId, sessionId }: SessionRef) =>
  db
    .prepare(
      `SELECT ${BUBBLE_DEVICE_COLUMNS}
       FROM push_devices d LEFT JOIN notification_preferences p ON p.user_id = d.user_id
       WHERE d.session_id = ?2 AND d.user_id = ?1`,
    )
    .bind(userId, sessionId)
    .first<BubbleDevice>();

export const deleteDevice = (db: D1Database, { userId, sessionId }: SessionRef) =>
  db
    .prepare("DELETE FROM push_devices WHERE session_id = ?2 AND user_id = ?1")
    .bind(userId, sessionId)
    .run();

/** Quita uno que su servicio dio por perdido, salvo que ya se haya renovado con otra dirección. */
export const deleteGoneDevice = (db: D1Database, { userId, sessionId, endpoint }: Device) =>
  db
    .prepare("DELETE FROM push_devices WHERE session_id = ?2 AND user_id = ?1 AND endpoint = ?3")
    .bind(userId, sessionId, endpoint)
    .run();

/** Los dispositivos con sesión vigente de esa persona, si quiere saber qué hacen sus asistentes. */
export async function findAssistantDevices(
  db: D1Database,
  userId: string,
  now: Date,
): Promise<BubbleDevice[]> {
  const { results } = await db
    .prepare(
      `SELECT ${BUBBLE_DEVICE_COLUMNS}
       FROM push_devices d JOIN session s ON s.id = d.session_id AND s.expires_at > ?2
         LEFT JOIN notification_preferences p ON p.user_id = d.user_id
       WHERE d.user_id = ?1 AND COALESCE(p.assistants, 1) = 1`,
    )
    .bind(userId, now.getTime())
    .all<BubbleDevice>();
  return results;
}
