import { ASSISTANT_USE_INTERVAL_MS, localDate } from "contract";
import { briefDate } from "@/shared/utils/dates";

/** Más que el atraso con que la API lo guarda: uno en uso siempre sale «Hace poco». */
const RECENT_MS = 2 * ASSISTANT_USE_INTERVAL_MS;

/** Cuándo entró por última vez. Por día, y no por hora: lo guardado puede ir atrasado. */
export function describeLastUse(lastUsedAt: number | null, now: Date): string {
  if (lastUsedAt === null) return "Aún no se usa";
  if (now.getTime() - lastUsedAt < RECENT_MS) return "Hace poco";
  return briefDate(localDate(new Date(lastUsedAt)), localDate(now));
}
