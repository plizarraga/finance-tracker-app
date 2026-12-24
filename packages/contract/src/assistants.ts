export const MAX_ASSISTANT_NAME_LENGTH = 60;

/** Lo que puede durar un token, en días. `null` es «Nunca». */
export const TOKEN_TERMS = [30, 60, 90, 365, null] as const;
export type TokenTerm = (typeof TOKEN_TERMS)[number];

/** Lo que un asistente puede hacerle a un movimiento. Deshacer no es otro cambio: marca el que revierte. */
export const ASSISTANT_ACTIONS = ["create", "edit"] as const;

export const ASSISTANT_CHANGE_PAGE_SIZE = 50;

/** Cada cuánto se guarda, a lo más, que un asistente se usó: `lastUsedAt` puede ir así de atrasado. */
export const ASSISTANT_USE_INTERVAL_MS = 60 * 60 * 1000;

/** `timeZone` es una zona que el entorno conoce, como «America/Hermosillo». */
export function isTimeZone(timeZone: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat("en-CA", { timeZone }));
  } catch {
    return false;
  }
}

/** El día `YYYY-MM-DD` que marca el calendario en esa zona. Un asistente no manda el suyo: se calcula. */
export function localDateIn(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const valueOf = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${valueOf("year")}-${valueOf("month")}-${valueOf("day")}`;
}
