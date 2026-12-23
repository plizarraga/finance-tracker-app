import type { D1Database } from "@cloudflare/workers-types";
import { localDateIn, monthToClose, type PushMessage } from "contract";
import type { Vapid } from "../../core/web-push/vapid.ts";
import {
  claimNotices,
  countDueTemplates,
  findCardsDue,
  findClosingStates,
  findScheduledDevices,
  type PersonDay,
  releaseNotices,
  type ScheduledDevice,
} from "./daily-notices.repository.ts";
import { deliver } from "./deliver.ts";
import { cardPaymentNotice, monthClosingNotice, templatesNotice } from "./notices.ts";

const MINUTES_PER_DAY = 24 * 60;
/** A las 9:00 del dispositivo. */
const NOTICE_MINUTE = 9 * 60;
/** El pago de la tarjeta se avisa el mismo día y tres antes. */
const CARD_DAYS_LEFT = [0, 3];
/** El cierre se avisa el día 1, y el 5 si sigue pendiente. */
const CLOSING_DAY = "01";
const CLOSING_REMINDER_DAY = "05";
/** Cuántos se mandan a la vez: un Worker no abre más de seis conexiones. */
const BATCH_SIZE = 6;

type DeviceToday = { device: ScheduledDevice; today: string; minute: number };
type Pending = DeviceToday & { message: PushMessage };
type PersonMessage = PersonDay & { message: PushMessage };

/** Qué minuto del día es en esa zona. */
function minuteIn(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  const valueOf = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return valueOf("hour") * 60 + valueOf("minute");
}

/**
 * Ya son las 9:00 y a esa hora el dispositivo estaba activo. Uno activado después empieza mañana: si no, volver a
 * entrar el mismo día repetiría lo que ya se avisó en la sesión anterior.
 */
function isDue({ device, minute }: DeviceToday, now: Date): boolean {
  const minutesSince = minute - NOTICE_MINUTE;
  return minutesSince >= 0 && device.createdAt < now.getTime() - minutesSince * 60_000;
}

/** Las personas de esos dispositivos con el interruptor encendido, sin repetir. */
function peopleWith(devices: DeviceToday[], kind: "templates" | "cardPayments" | "monthClosing") {
  const people = devices
    .filter(({ device }) => device[kind] === 1)
    .map(({ device: { userId }, today }) => ({ userId, today }));
  return [
    ...new Map(people.map((person) => [`${person.userId} ${person.today}`, person])).values(),
  ];
}

/** Lo que hay que decirle hoy a cada quien. */
async function findMessages(db: D1Database, devices: DeviceToday[]): Promise<PersonMessage[]> {
  const closingPeople = peopleWith(devices, "monthClosing").filter(({ today }) =>
    [CLOSING_DAY, CLOSING_REMINDER_DAY].includes(today.slice(8)),
  );
  const [templates, cards, closings] = await Promise.all([
    countDueTemplates(db, peopleWith(devices, "templates")),
    findCardsDue(db, peopleWith(devices, "cardPayments"), CARD_DAYS_LEFT),
    findClosingStates(db, closingPeople),
  ]);
  return [
    ...templates.map(({ count, ...person }) => ({ ...person, message: templatesNotice(count) })),
    ...cards.map(({ userId, today, daysLeft, ...card }) => ({
      userId,
      today,
      message: cardPaymentNotice(card, daysLeft),
    })),
    ...closings.flatMap(({ userId, today, openingDate, lastClosed }) => {
      const accounts = openingDate === null ? [] : [{ archived: false, openingDate }];
      const month = monthToClose(today, accounts, lastClosed);
      const isReminder = today.endsWith(CLOSING_REMINDER_DAY);
      return month ? { userId, today, message: monthClosingNotice(month, isReminder) } : [];
    }),
  ];
}

const claimOf = ({ device: { sessionId }, today, message }: Pending) => ({
  sessionId,
  localDate: today,
  notice: message.tag,
});

/** Manda los que nadie ha mandado hoy y suelta los que fallaron. */
async function sendBatch(db: D1Database, vapid: Vapid, batch: Pending[]): Promise<void> {
  const claimed = await claimNotices(db, batch.map(claimOf));
  const isClaimed = ({ device, message }: Pending) =>
    claimed.some(
      ({ sessionId, notice }) => sessionId === device.sessionId && notice === message.tag,
    );
  const results = await Promise.all(
    batch.filter(isClaimed).map(async (pending) => {
      const { device, message, minute } = pending;
      // Es de hoy: si el teléfono sigue apagado a medianoche, ya no se entrega.
      const ttlSeconds = (MINUTES_PER_DAY - minute) * 60;
      const outcome = await deliver(db, vapid, device, { message, ttlSeconds, urgency: "normal" });
      return { pending, outcome };
    }),
  );
  const failed = results.filter(({ outcome }) => outcome === "failed");
  if (failed.length)
    await releaseNotices(
      db,
      failed.map(({ pending }) => claimOf(pending)),
    );
}

/**
 * Manda a cada dispositivo los avisos del día que le toquen desde las 9:00 de su zona. Se puede correr las veces que
 * sea: cada uno sale una vez, y el que falló se intenta de nuevo mientras siga siendo ese día.
 */
export async function sendDailyNotices(db: D1Database, vapid: Vapid, now: Date): Promise<void> {
  const devices = (await findScheduledDevices(db, now))
    .map((device) => ({
      device,
      today: localDateIn(now, device.timeZone),
      minute: minuteIn(now, device.timeZone),
    }))
    .filter((device) => isDue(device, now));
  if (devices.length === 0) return;

  const messages = await findMessages(db, devices);
  const pending = devices.flatMap((due) =>
    messages
      .filter(({ userId, today }) => userId === due.device.userId && today === due.today)
      .map(({ message }) => ({ ...due, message })),
  );
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    // De uno en uno los grupos, por el tope de conexiones.
    await sendBatch(db, vapid, pending.slice(i, i + BATCH_SIZE));
  }
}
