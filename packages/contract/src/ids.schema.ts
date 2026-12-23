import { z } from "zod";

export const idSchema = z.uuid().toLowerCase();

/** Toda alta acepta el `id` que genere el cliente: repetirla con el mismo no duplica nada. */
export const newIdSchema = idSchema.optional();
