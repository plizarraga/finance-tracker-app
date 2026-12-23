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
export type ScheduledDevice = Device &
  PreferenceFlags & { userId: string; timeZone: string; createdAt: number };

/** Los días en que un reclamo todavía puede hacer falta: entre dos zonas hay hasta 26 horas. */
const CLAIM_DAYS = 3;

const PERSON_DAYS = `(SELECT value ->> 'userId' AS user_id, value ->> 'today' AS today FROM json_each(?1)) p`;

/** Los dispositivos con sesión vigente. De paso quita los de sesiones vencidas y los reclamos de días pasados. */
export async function findScheduledDevices(db: D1Database, now: Date): Promise<ScheduledDevice[]> {
  const [, , devices] = await db.batch<ScheduledDevice>([
    db
      .prepare(
        `DELETE FROM push_devices WHERE NOT EXISTS (
           SELECT 1 FROM session s WHERE s.id = push_devices.session_id AND s.expires_at > ?1)`,
      )
      .bind(now.getTime()),
    db
      .prepare("DELETE FROM daily_notices_sent WHERE local_date < date(?1 / 1000, 'unixepoch', ?2)")
      .bind(now.getTime(), `-${CLAIM_DAYS} days`),
    db.prepare(
      `SELECT ${DEVICE_COLUMNS}, d.user_id AS userId, d.time_zone AS timeZone,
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

/** Un aviso del día en un dispositivo; `notice` es su `tag`. */
export type Claim = { sessionId: string; localDate: string; notice: string };

/**
 * Aparta los avisos que nadie ha mandado hoy y devuelve solo esos. Va antes de mandarlos: es lo que impide que dos
 * tareas a la vez manden el mismo. Un dispositivo apagado mientras tanto ya no aparta nada.
 */
export async function claimNotices(db: D1Database, claims: Claim[]): Promise<Claim[]> {
  const { results } = await db
    .prepare(
      `INSERT INTO daily_notices_sent (session_id, local_date, notice)
       SELECT d.session_id, claim.value ->> 'localDate', claim.value ->> 'notice'
       FROM json_each(?1) claim CROSS JOIN push_devices d
       WHERE d.session_id = claim.value ->> 'sessionId'
       ON CONFLICT DO NOTHING
       RETURNING session_id AS sessionId, local_date AS localDate, notice`,
    )
    .bind(JSON.stringify(claims))
    .all<Claim>();
  return results;
}

/** Suelta los que no salieron, para intentarlos en la hora siguiente. */
export const releaseNotices = (db: D1Database, claims: Claim[]) =>
  db
    .prepare(
      `DELETE FROM daily_notices_sent WHERE (session_id, local_date, notice) IN (
         SELECT value ->> 'sessionId', value ->> 'localDate', value ->> 'notice' FROM json_each(?1))`,
    )
    .bind(JSON.stringify(claims))
    .run();
