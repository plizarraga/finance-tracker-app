import { idSchema, localDateSchema, MAX_NAME_LENGTH, MAX_NOTE_LENGTH, parseCents } from "contract";
import { z } from "zod";

const toCents = (text: string, context: z.RefinementCtx) => {
  const cents = parseCents(text);
  if (cents !== null) return cents;
  context.addIssue({ code: "custom", message: "Esa cantidad es demasiado grande." });
  return z.NEVER;
};

/** Un monto en pesos, como texto para que nunca pase por decimales. Sale en centavos. */
export const amountField = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, {
    error: "Escribe el monto como texto, con dos decimales a lo más: «1234.50».",
  })
  .transform(toCents)
  .refine((cents) => cents > 0, { error: "El monto debe ser mayor que cero." })
  .describe("Monto en pesos, como texto con dos decimales a lo más: «1234.50». Siempre positivo.");

export const balanceField = z
  .string()
  .regex(/^-?\d{1,12}(\.\d{1,2})?$/, {
    error: "Escribe el saldo como texto, con dos decimales a lo más: «1234.50».",
  })
  .transform(toCents);

export const idField = (description: string) => idSchema.describe(description);

export const dateField = localDateSchema.describe("Día «YYYY-MM-DD».");

export const nameField = z
  .string()
  .trim()
  .max(MAX_NAME_LENGTH)
  .describe("Nombre corto con el que la persona lo reconoce, por ejemplo el del comercio.");

export const noteField = z.string().trim().max(MAX_NOTE_LENGTH).describe("Nota opcional.");

export const keyField = z
  .string()
  .trim()
  .min(8)
  .max(100)
  .describe(
    "Clave única de esta petición, por ejemplo un UUID. Repite la misma solo para reintentar lo mismo: no se duplica.",
  );
