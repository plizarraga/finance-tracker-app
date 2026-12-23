import { z } from "zod";
import { ACCOUNT_KINDS } from "./accounts.ts";
import { idSchema, newIdSchema } from "./ids.schema.ts";
import { localDateSchema } from "./local-date.schema.ts";
import { centsSchema } from "./money.schema.ts";

const fields = z.strictObject({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(ACCOUNT_KINDS),
  /** Con signo: en una tarjeta de crédito, negativo es lo que se debe. */
  openingCents: centsSchema,
  openingDate: localDateSchema,
  earnsYield: z.boolean(),
  sortOrder: z.int().min(0).max(10_000),
  /** Día de corte. Solo en crédito; hasta el 28, que existe en todos los meses. */
  statementDay: z.int().min(1).max(28).nullable(),
});

export const createAccountSchema = fields.extend({
  id: newIdSchema,
  earnsYield: fields.shape.earnsYield.default(false),
  sortOrder: fields.shape.sortOrder.default(0),
  statementDay: fields.shape.statementDay.optional(),
});
export type NewAccount = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = fields.partial();
export type AccountChange = z.infer<typeof updateAccountSchema>;

export const accountSchema = fields.extend({
  id: idSchema,
  archived: z.boolean(),
  /** Apertura + entradas − salidas desde la fecha de apertura. */
  balanceCents: z.int(),
  /** El último día en que su saldo coincidió con lo que había en el banco. */
  lastReconciledDate: localDateSchema.nullable(),
  /** Hasta cuándo se paga el último corte comparado de una tarjeta. `null` si no falta nada por pagar. */
  paymentDueDate: localDateSchema.nullable(),
});
export type Account = z.infer<typeof accountSchema>;

export const accountListSchema = z.strictObject({ accounts: z.array(accountSchema) });
