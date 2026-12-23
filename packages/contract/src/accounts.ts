import { z } from "zod";
import { idSchema, newIdSchema } from "./ids.ts";
import { localDateSchema } from "./local-date.ts";
import { centsSchema } from "./money.ts";

export const ACCOUNT_KINDS = ["checking", "cash", "voucher", "investment", "credit"] as const;

const fields = z.strictObject({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(ACCOUNT_KINDS),
  /** Con signo: en una tarjeta de crédito, negativo es lo que se debe. */
  openingCents: centsSchema,
  openingDate: localDateSchema,
  earnsYield: z.boolean(),
  sortOrder: z.int().min(0).max(10_000),
});

export const createAccountSchema = fields.extend({
  id: newIdSchema,
  earnsYield: fields.shape.earnsYield.default(false),
  sortOrder: fields.shape.sortOrder.default(0),
});
export type NewAccount = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = fields.partial();
export type AccountChange = z.infer<typeof updateAccountSchema>;

export const accountSchema = fields.extend({
  id: idSchema,
  archived: z.boolean(),
  /** Apertura + entradas − salidas desde la fecha de apertura. */
  balanceCents: z.int(),
});
export type Account = z.infer<typeof accountSchema>;

export const accountListSchema = z.strictObject({ accounts: z.array(accountSchema) });
