import { z } from "zod";

/** Día local `YYYY-MM-DD`, sin hora. Solo acepta días que existen. */
export const localDateSchema = z.iso.date();
