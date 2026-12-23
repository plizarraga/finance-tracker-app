import { localDate } from "contract";
import { briefDate } from "@/shared/utils/dates";

const TWO_HOURS = 2 * 3_600_000;

/** Cuándo entró por última vez. Por día, y no por hora: la API lo anota a lo más una vez por hora. */
export function describeLastUse(lastUsedAt: number | null, now: Date): string {
  if (lastUsedAt === null) return "Aún no se usa";
  if (now.getTime() - lastUsedAt < TWO_HOURS) return "Hace poco";
  return briefDate(localDate(new Date(lastUsedAt)), localDate(now));
}
