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
  /**
   * Hasta cuándo se paga el último corte comparado de una tarjeta. `null` si no falta nada por pagar. La app ya usa
   * `card`: se conserva para las versiones de antes que siguen guardadas en el teléfono.
   */
  paymentDueDate: localDateSchema.nullable(),
});
export type Account = z.infer<typeof accountSchema>;

/**
 * `today` es el día local de quien pide; sin él, como lo pide una app de antes, no llegan los datos de tarjeta. No se
 * exige que se parezca al del servidor: con la fecha del teléfono mal puesta, los saldos se siguen viendo.
 */
export const accountListQuerySchema = z.strictObject({ today: localDateSchema.optional() });

/** Lo que la lista dice de una tarjeta de crédito, igual que su pantalla. */
export const cardOverviewSchema = z.strictObject({
  /** El vigente hoy. `null` si no se ha capturado ninguno. */
  limitCents: z.int().nullable(),
  /** El último corte ya pasado. `null` sin día de corte o si fue antes de la apertura. */
  statement: z
    .strictObject({
      /** Lo que falta pagar; nunca menos de cero. */
      remainingCents: z.int(),
      /** La del banco o, si no se ha comparado, la que se supone. */
      dueDate: localDateSchema,
    })
    .nullable(),
  nextStatementDate: localDateSchema.nullable(),
});
export type CardOverview = z.infer<typeof cardOverviewSchema>;

export const listedAccountSchema = accountSchema.extend({
  /** Solo en las de crédito, y si se dijo qué día es. */
  card: cardOverviewSchema.nullable(),
});
export type ListedAccount = z.infer<typeof listedAccountSchema>;

export const accountListSchema = z.strictObject({ accounts: z.array(listedAccountSchema) });
