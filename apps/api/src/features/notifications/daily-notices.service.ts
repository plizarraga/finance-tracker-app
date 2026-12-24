import type { D1Database } from "@cloudflare/workers-types";
import { localDateIn, monthToClose } from "contract";
import type { Vapid } from "../../core/web-push/vapid.ts";
import {
  countDueTemplates,
  type DueCount,
  findCardsDue,
  findClosingStates,
  findScheduledDevices,
  type PersonDay,
  returnNotices,
  saveDecisions,
  type ScheduledDevice,
  takeNotices,
} from "./daily-notices.repository.ts";
import { deliver } from "./deliver.ts";
import { bubbleOf } from "./icon-bubble.ts";
import {
  cardPaymentNotice,
  monthClosingNotice,
  type NoticeContent,
  templatesNotice,
} from "./notices.ts";
import { peopleWith } from "./people-with.ts";

const MINUTES_PER_DAY = 24 * 60;
/** A las 9:00 del dispositivo. */
const NOTICE_MINUTE = 9 * 60;
/** El pago de la tarjeta se avisa el mismo día y tres antes. */
const CARD_DAYS_LEFT = [0, 3];
/** El cierre se avisa el día 1, y el 5 si sigue sin cerrar. */
const CLOSING_DAY = "01";
const CLOSING_REMINDER_DAY = "05";
/** Cuántos se mandan a la vez: un Worker no abre más de seis conexiones. */
const BATCH_SIZE = 6;

type DeviceToday = { device: ScheduledDevice; today: string; minute: number };
type DeviceMessage = DeviceToday & { message: NoticeContent; bubble: number | undefined };
type PersonMessage = PersonDay & { message: NoticeContent };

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

/** Lo que hay que decirle hoy a cada quien, y cuántas plantillas le tocan. */
async function findMessages(
  db: D1Database,
  devices: DeviceToday[],
): Promise<{ messages: PersonMessage[]; dueCounts: DueCount[] }> {
  const closingPeople = peopleWith(devices, "monthClosing").filter(({ today }) =>
    [CLOSING_DAY, CLOSING_REMINDER_DAY].includes(today.slice(8)),
  );
  const [dueCounts, cards, closings] = await Promise.all([
    countDueTemplates(db, peopleWith(devices, "templates")),
    findCardsDue(db, peopleWith(devices, "cardPayments"), CARD_DAYS_LEFT),
    findClosingStates(db, closingPeople),
  ]);
  const messages = [
    ...dueCounts.map(({ count, ...person }) => ({ ...person, message: templatesNotice(count) })),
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
  return { messages, dueCounts };
}

const refOf = ({ device: { sessionId }, message }: DeviceMessage) => ({
  sessionId,
  notice: message.tag,
});

/** Manda los que siguen pendientes; los que fallan lo vuelven a estar. */
async function sendBatch(db: D1Database, vapid: Vapid, batch: DeviceMessage[]): Promise<void> {
  const taken = await takeNotices(db, batch.map(refOf));
  const isTaken = ({ device, message }: DeviceMessage) =>
    taken.some(({ sessionId, notice }) => sessionId === device.sessionId && notice === message.tag);
  const results = await Promise.all(
    batch.filter(isTaken).map(async (deviceMessage) => {
      const { device, message, minute, bubble } = deviceMessage;
      // Es de hoy: si el dispositivo sigue apagado a medianoche, ya no se entrega.
      const ttlSeconds = (MINUTES_PER_DAY - minute) * 60;
      const notice = { message, ttlSeconds, urgency: "normal", bubble } as const;
      const outcome = await deliver(db, vapid, device, notice);
      return { deviceMessage, outcome };
    }),
  );
  const failed = results.filter(({ outcome }) => outcome === "failed");
  if (failed.length)
    await returnNotices(
      db,
      failed.map(({ deviceMessage }) => refOf(deviceMessage)),
    );
}

/**
 * Manda a cada dispositivo los avisos del día. La primera vez que corre desde las 9:00 de su zona decide cuáles son;
 * las siguientes solo reintentan los que fallaron, si todavía aplican. Se puede correr las veces que sea.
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

  const { messages, dueCounts } = await findMessages(db, devices);
  const messagesFor = ({ device, today }: DeviceToday) =>
    messages
      .filter((person) => person.userId === device.userId && person.today === today)
      .map(({ message }) => message);
  await saveDecisions(
    db,
    devices.map((due) => ({
      sessionId: due.device.sessionId,
      today: due.today,
      notices: messagesFor(due).map(({ tag }) => tag),
    })),
  );

  // Todos los que aplican ahora; de ellos solo salen los que siguen pendientes.
  const current = devices.flatMap((due) =>
    messagesFor(due).map((message) => ({
      ...due,
      message,
      bubble: bubbleOf(due.device, due.today, dueCounts),
    })),
  );
  for (let i = 0; i < current.length; i += BATCH_SIZE) {
    // De uno en uno los grupos, por el tope de conexiones.
    await sendBatch(db, vapid, current.slice(i, i + BATCH_SIZE));
  }
}
