import { z } from "zod";
import { addDays } from "./local-date.ts";

/** Día local `YYYY-MM-DD`, sin hora. Solo acepta días que existen. */
export const localDateSchema = z.iso.date();

/**
 * El día local de quien pide algo que depende de «hoy»: el servidor no lo sabe. No puede alejarse más de un
 * día del de UTC, que es lo que da cualquier zona horaria.
 */
export const todaySchema = localDateSchema.refine((today) => {
  const utc = new Date().toISOString().slice(0, 10);
  return today >= addDays(utc, -1) && today <= addDays(utc, 1);
});
