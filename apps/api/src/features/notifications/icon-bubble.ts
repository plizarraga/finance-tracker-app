import type { D1Database } from "@cloudflare/workers-types";
import { localDateIn } from "contract";
import { countDueTemplates, type DueCount } from "./daily-notices.repository.ts";
import type { BubbleDevice } from "./notifications.repository.ts";
import { peopleWith } from "./people-with.ts";

/*
 * La burbuja del ícono de la app: cuántas plantillas tocan, el día del dispositivo. Viaja con cualquier aviso, solo a
 * quien quiere el de plantillas (ADR 0013).
 */

/** La de ese dispositivo, o `undefined` si no la quiere. Quien no sale en `counts` no tiene ninguna que toque. */
export const bubbleOf = (
  { userId, templates }: Pick<BubbleDevice, "userId" | "templates">,
  today: string,
  counts: DueCount[],
): number | undefined =>
  templates === 1
    ? (counts.find((person) => person.userId === userId && person.today === today)?.count ?? 0)
    : undefined;

/** Cómo saber la de cada uno de esos dispositivos. Nunca lanza: si no se pudo contar, el aviso va sin número. */
export async function findBubbles(
  db: D1Database,
  devices: BubbleDevice[],
  now: Date,
): Promise<(device: BubbleDevice) => number | undefined> {
  const todayOf = ({ timeZone }: BubbleDevice) => localDateIn(now, timeZone);
  try {
    const people = peopleWith(
      devices.map((device) => ({ device, today: todayOf(device) })),
      "templates",
    );
    const counts = people.length ? await countDueTemplates(db, people) : [];
    return (device) => bubbleOf(device, todayOf(device), counts);
  } catch (error) {
    const reason = error instanceof Error ? error.name : "Error";
    console.error("No se contaron las plantillas", { reason });
    return () => undefined;
  }
}
