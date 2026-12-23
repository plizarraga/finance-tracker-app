import { z } from "zod";

/** Día local `YYYY-MM-DD`, sin hora. Solo acepta días que existen. */
export const localDateSchema = z.iso.date();

/** El día que marca el reloj de quien la llama. En el Worker, ese reloj es UTC. */
export function localDate(at: Date): string {
  const month = String(at.getMonth() + 1).padStart(2, "0");
  return `${at.getFullYear()}-${month}-${String(at.getDate()).padStart(2, "0")}`;
}

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Lo más lejos que puede ir un movimiento: un día después del de UTC, para no fallar en ninguna zona horaria. */
export const latestMovementDate = (now: Date): string => addDays(now.toISOString().slice(0, 10), 1);
