import type { D1Database } from "@cloudflare/workers-types";
import { type NotificationPreferences, statementPendingCents } from "contract";
import { LAST_STATEMENT, STATEMENT_PAID } from "../accounts/accounts.repository.ts";
import { DEVICE_COLUMNS, type Device, PREFERENCE_COLUMNS } from "./notifications.repository.ts";

/*
 * Lo que necesita la tarea del día. Las lecturas no son de una persona, sino de todas las que tienen un dispositivo:
 * reciben la lista en un JSON y cada fila dice de quién es, para no hacer una consulta por usuario.
 */

/** Una persona y el día que es para ella. Con dispositivos en dos zonas puede haber dos. */
export type PersonDay = { userId: string; today: string };

type PreferenceFlags = Record<keyof NotificationPreferences, number>;
export type ScheduledDevice = Device & PreferenceFlags & { timeZone: string; createdAt: number };

const PERSON_DAYS = `(SELECT value ->> 'userId' AS user_id, value ->> 'today' AS today FROM json_each(?1)) p`;

/** Los dispositivos con sesión vigente. De paso quita los de sesiones vencidas. */
export async function findScheduledDevices(db: D1Database, now: Date): Promise<ScheduledDevice[]> {
  const [, devices] = await db.batch<ScheduledDevice>([
    db
      .prepare(
        `DELETE FROM push_devices WHERE NOT EXISTS (
           SELECT 1 FROM session s WHERE s.id = push_devices.session_id AND s.expires_at > ?1)`,
      )
      .bind(now.getTime()),
    db.prepare(
      `SELECT ${DEVICE_COLUMNS}, d.time_zone AS timeZone,
         d.created_at AS createdAt, ${PREFERENCE_COLUMNS}
       FROM push_devices d LEFT JOIN notification_preferences p ON p.user_id = d.user_id
       ORDER BY d.session_id`,
    ),
  ]);
  return devices?.results ?? [];
}

/** Cuántas plantillas tocan ya, sin las que no se pueden registrar por usar algo archivado. */
export async function countDueTemplates(db: D1Database, people: PersonDay[]) {
  const { results } = await db
    .prepare(
      `SELECT p.user_id AS userId, p.today, COUNT(*) AS count
       FROM ${PERSON_DAYS} CROSS JOIN templates t
       WHERE t.user_id = p.user_id AND t.next_date <= p.today
         AND NOT EXISTS (
           SELECT 1 FROM accounts a WHERE a.user_id = t.user_id
             AND a.id IN (t.account_id, t.to_account_id) AND a.archived_at IS NOT NULL)
         AND NOT EXISTS (
           SELECT 1 FROM categories c WHERE c.user_id = t.user_id AND c.id = t.category_id
             AND c.archived_at IS NOT NULL)
       GROUP BY p.user_id, p.today`,
    )
    .bind(JSON.stringify(people))
    .all<PersonDay & { count: number }>();
  return results;
}

/** Las tarjetas con algo por pagar de su último corte comparado, si vence en alguno de esos días. */
export async function findCardsDue(db: D1Database, people: PersonDay[], daysLeft: number[]) {
  const { results } = await db
    .prepare(
      `SELECT p.user_id AS userId, p.today, a.id AS accountId, a.name, days.value AS daysLeft,
         cs.bank_cents AS bankCents, ${STATEMENT_PAID} AS paidCents
       FROM ${PERSON_DAYS} CROSS JOIN accounts a JOIN ${LAST_STATEMENT}
         JOIN json_each(?2) days ON cs.due_date = date(p.today, '+' || days.value || ' days')
       WHERE a.user_id = p.user_id AND a.archived_at IS NULL`,
    )
    .bind(JSON.stringify(people), JSON.stringify(daysLeft))
    .all<
      PersonDay & {
        accountId: string;
        name: string;
        daysLeft: number;
        bankCents: number;
        paidCents: number;
      }
    >();
  return results.filter((card) => statementPendingCents(card) > 0);
}

/** Lo que pide `monthToClose`, de cada quien: la apertura más antigua entre lo no archivado y el último mes cerrado. */
export async function findClosingStates(db: D1Database, people: PersonDay[]) {
  const { results } = await db
    .prepare(
      `SELECT p.user_id AS userId, p.today,
         (SELECT MIN(a.opening_date) FROM accounts a
          WHERE a.user_id = p.user_id AND a.archived_at IS NULL) AS openingDate,
         (SELECT MAX(mc.month) FROM month_closings mc
          WHERE mc.user_id = p.user_id AND mc.closed_at IS NOT NULL) AS lastClosed
       FROM ${PERSON_DAYS}`,
    )
    .bind(JSON.stringify(people))
    .all<PersonDay & { openingDate: string | null; lastClosed: string | null }>();
  return results;
}

/** Lo que se decidió decirle hoy a un dispositivo; puede ser nada. */
export type DayDecision = { sessionId: string; today: string; notices: string[] };

/** Un dispositivo `d` de la lista `?1` para el que aún no se decide ese día. */
const UNDECIDED =
  "d.session_id = day.value ->> 'sessionId' AND COALESCE(d.decided_on, '') < day.value ->> 'today'";

/**
 * Deja pendientes los avisos de cada dispositivo, y anota el día aunque no haya ninguno: lo que aparezca más tarde ya
 * no avisa hoy. Quien ya tenía el día decidido no cambia. Lo que ayer no salió se descarta.
 */
export async function saveDecisions(db: D1Database, decisions: DayDecision[]): Promise<void> {
  const days = JSON.stringify(decisions);
  await db.batch([
    db
      .prepare(
        `DELETE FROM pending_notices WHERE session_id IN (
           SELECT d.session_id FROM json_each(?1) day CROSS JOIN push_devices d WHERE ${UNDECIDED})`,
      )
      .bind(days),
    db
      .prepare(
        `INSERT INTO pending_notices (session_id, notice, created_at)
         SELECT d.session_id, notice.value, ?2
         FROM json_each(?1) day CROSS JOIN push_devices d JOIN json_each(day.value, '$.notices') notice
         WHERE ${UNDECIDED}`,
      )
      .bind(days, Date.now()),
    db
      .prepare(
        `UPDATE push_devices AS d SET decided_on = day.value ->> 'today'
         FROM json_each(?1) day WHERE ${UNDECIDED}`,
      )
      .bind(days),
  ]);
}

/** Un aviso en un dispositivo; `notice` es su `tag`. */
export type NoticeRef = { sessionId: string; notice: string };

/**
 * Saca de los pendientes esos avisos y devuelve solo los que lo estaban. Va antes de mandarlos: es lo que impide que
 * dos tareas a la vez manden el mismo.
 */
export async function takeNotices(db: D1Database, notices: NoticeRef[]): Promise<NoticeRef[]> {
  const { results } = await db
    .prepare(
      `DELETE FROM pending_notices WHERE (session_id, notice) IN (
         SELECT value ->> 'sessionId', value ->> 'notice' FROM json_each(?1))
       RETURNING session_id AS sessionId, notice`,
    )
    .bind(JSON.stringify(notices))
    .all<NoticeRef>();
  return results;
}

/** Devuelve a los pendientes los que no salieron, salvo de un dispositivo que se apagó mientras tanto. */
export const returnNotices = (db: D1Database, notices: NoticeRef[]) =>
  db
    .prepare(
      `INSERT INTO pending_notices (session_id, notice, created_at)
       SELECT d.session_id, failed.value ->> 'notice', ?2
       FROM json_each(?1) failed CROSS JOIN push_devices d
       WHERE d.session_id = failed.value ->> 'sessionId'
       ON CONFLICT DO NOTHING`,
    )
    .bind(JSON.stringify(notices), Date.now())
    .run();
