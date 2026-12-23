import { localDate } from "contract";
import { daysBetween, onDay } from "@/shared/utils/dates";

const SOON_DAYS = 7;

export type Expiry = { state: "never" | "later" | "soon" | "expired"; text: string };

/** Cuándo caduca un token y si ya hay que avisarlo. Los días son de calendario: mañana es «mañana» aunque falten horas. */
export function describeExpiry(expiresAt: number | null, now: number): Expiry {
  if (expiresAt === null) return { state: "never", text: "No caduca" };
  const today = localDate(new Date(now));
  const day = localDate(new Date(expiresAt));
  if (expiresAt <= now) return { state: "expired", text: `Caducó ${onDay(day, today)}` };
  const days = daysBetween(today, day);
  if (days > SOON_DAYS) return { state: "later", text: `Caduca ${onDay(day, today)}` };
  return { state: "soon", text: `Caduca ${days > 1 ? `en ${days} días` : onDay(day, today)}` };
}

/** Lo que pide atención: caduca pronto o ya caducó. */
export const needsNewToken = ({ state }: Expiry) => state === "soon" || state === "expired";
