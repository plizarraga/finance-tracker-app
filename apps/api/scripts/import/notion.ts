import { localDateSchema } from "contract";

/*
 * Los valores de una exportación de Notion. Cada función regresa `null` si no entiende el texto: quien
 * llama dice en qué archivo y en qué fila está.
 */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const AMOUNT = /^\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}|\d{2}5))?$/;

/** Un monto en milésimos enteros, porque algunos traen medio centavo. */
export function parseAmount(text: string): number | null {
  const [, whole, fraction = ""] = AMOUNT.exec(text) ?? [];
  if (whole === undefined) return null;
  const mills = Number(whole.replaceAll(",", "")) * 1000 + Number(fraction.padEnd(3, "0"));
  return Number.isSafeInteger(mills) ? mills : null;
}

/** «December 31, 2024» → `2024-12-31`. */
export function parseDay(text: string): string | null {
  const [, name = "", day = "", year] = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text) ?? [];
  const month = String(MONTHS.indexOf(name) + 1).padStart(2, "0");
  const date = `${year}-${month}-${day.padStart(2, "0")}`;
  return localDateSchema.safeParse(date).success ? date : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Lo que marca el reloj de `timeZone` en ese instante, escrito como si fuera UTC. */
function clockAt(instant: number, timeZone: string): number {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(instant).map(({ type, value }) => [type, Number(value)]),
  );
  const { year = 0, month = 0, day = 0, hour = 0, minute = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute);
}

const DAY_MS = 86_400_000;

/**
 * El instante en que el reloj de `timeZone` marca esa hora. Si el cambio de horario la repite, la primera;
 * si se la salta, `null`: Notion no pudo registrarla, así que la zona está mal.
 */
export function zonedInstant(
  date: string,
  hour: number,
  minute: number,
  timeZone: string,
): number | null {
  const clock = Date.parse(`${date}T00:00:00Z`) + (hour * 60 + minute) * 60_000;
  const instants = [clock - DAY_MS, clock + DAY_MS]
    .map((near) => clock - (clockAt(near, timeZone) - near))
    .filter((instant) => clockAt(instant, timeZone) === clock);
  return instants.length > 0 ? Math.min(...instants) : null;
}

/** «December 31, 2024 4:05 PM» en `timeZone` → milisegundos UTC. */
export function parseCreatedAt(text: string, timeZone: string): number | null {
  const [, day = "", hour, minute, half] =
    /^(.+) (1[0-2]|[1-9]):([0-5]\d) (AM|PM)$/.exec(text) ?? [];
  const date = parseDay(day);
  if (!date) return null;
  return zonedInstant(
    date,
    (Number(hour) % 12) + (half === "PM" ? 12 : 0),
    Number(minute),
    timeZone,
  );
}

/**
 * El nombre de una relación, sin su URL ni los `Untitled` de delante. No parte por comas, porque un nombre
 * puede llevarlas. Vacío si no hay ninguna y `null` si hay más de una.
 */
export function parseRelation(text: string): string | null {
  const rest = text.trim().replace(/^(?:Untitled(?: \(https?:\/\/[^\s)]*\))?(?:, |$))+/, "");
  const name = rest.replace(/ \(https?:\/\/[^\s)]*\)$/, "");
  return /\(https?:\/\//.test(name) ? null : name.trim();
}
