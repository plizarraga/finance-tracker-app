import { z } from "zod";
import { idSchema } from "./ids.schema.ts";
import { localDateSchema, todaySchema } from "./local-date.schema.ts";
import { centsSchema } from "./money.schema.ts";
import { MAX_CENTS } from "./money.ts";

export const cardQuerySchema = z.strictObject({ today: todaySchema });

export const creditLimitSchema = z.strictObject({
  /** Desde qué día aplica. */
  fromDate: localDateSchema,
  cents: z.int().min(1).max(MAX_CENTS),
});
export type CreditLimit = z.infer<typeof creditLimitSchema>;
export const setCreditLimitSchema = creditLimitSchema.pick({ cents: true });
export const creditLimitListSchema = z.strictObject({ limits: z.array(creditLimitSchema) });

/** Lo que dice el banco de un corte. Un monto negativo es saldo a favor. */
export const captureStatementSchema = z.strictObject({
  today: todaySchema,
  bankCents: centsSchema,
  dueDate: localDateSchema,
  /**
   * El pago mínimo. `null` lo quita; sin el campo, como lo manda una app de antes, se conserva el que haya mientras
   * quepa en lo que pide el banco.
   */
  minimumCents: z.int().min(1).max(MAX_CENTS).nullable().optional(),
});
export type StatementCapture = z.infer<typeof captureStatementSchema>;

/** `next` las pasa al corte siguiente; `own` las regresa al que les toca por su fecha. */
export const movePurchasesSchema = z.strictObject({
  movementIds: z.array(idSchema).min(1).max(100),
  to: z.enum(["next", "own"]),
});
export type PurchaseMove = z.infer<typeof movePurchasesSchema>;

export const cardPurchaseSchema = z.strictObject({
  id: idSchema,
  date: localDateSchema,
  name: z.string(),
  cents: z.int(),
});
export type CardPurchase = z.infer<typeof cardPurchaseSchema>;

/** Lo que se debe en total es `askedCents − paidCents + afterCents`. */
export const cardStatementSchema = z.strictObject({
  date: localDateSchema,
  /** Lo que se debía al cierre. Negativo si ya había saldo a favor. */
  askedCents: z.int(),
  /** Pagos, devoluciones y ajustes a favor posteriores al corte. */
  paidCents: z.int(),
  /** Lo que falta pagar según `statementPendingCents`; nunca menos de cero. */
  remainingCents: z.int(),
  /** Lo que se pagó de más: se descuenta de lo que hay después del corte. */
  overpaidCents: z.int(),
  /** Las salidas con un corte posterior. */
  afterCents: z.int(),
  suggestedDueDate: localDateSchema,
  /** Compras que tocaban en este corte y entraron en otro. */
  movedPurchases: z.array(cardPurchaseSchema),
  /** Lo que se capturó del banco, comparado con la app como está ahora. */
  captured: z
    .strictObject({
      bankCents: z.int(),
      dueDate: localDateSchema,
      /** El pago mínimo completo, sin descontar lo pagado. `null` si no se capturó. */
      minimumCents: z.int().nullable(),
      /** Banco − app: negativo si la app tiene de más. */
      differenceCents: z.int(),
      /** Si la app tiene de más, las compras cercanas al corte. */
      candidates: z.array(cardPurchaseSchema),
      /** Las candidatas que suman justo la diferencia. Vacío si ninguna combinación la da. */
      suggestedIds: z.array(idSchema),
    })
    .nullable(),
});
export type CardStatement = z.infer<typeof cardStatementSchema>;

export const cardSchema = z.strictObject({
  accountId: idSchema,
  statementDay: z.int().nullable(),
  /** El vigente hoy. `null` si no se ha capturado ninguno. */
  limitCents: z.int().nullable(),
  /** Del más reciente al más viejo. */
  limits: z.array(creditLimitSchema),
  availableCents: z.int().nullable(),
  /** Negativo si hay saldo a favor. */
  owedCents: z.int(),
  /** El último ya pasado. `null` sin día de corte o si fue antes de la apertura: de ese no hay nada registrado. */
  currentStatement: cardStatementSchema.nullable(),
  nextStatement: z
    .strictObject({ date: localDateSchema, suggestedDueDate: localDateSchema })
    .nullable(),
});
export type Card = z.infer<typeof cardSchema>;
