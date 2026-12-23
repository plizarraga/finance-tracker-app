import { z } from "zod";
import { idSchema } from "./ids.ts";
import { localDateSchema, todaySchema } from "./local-date.ts";
import { centsSchema, MAX_CENTS } from "./money.ts";
import { nextDueDate } from "./templates.ts";

/** El corte `months` meses después, o antes si es negativo. */
export const shiftStatementDate = (statementDate: string, months: number): string =>
  nextDueDate(statementDate, months, Number(statementDate.slice(8)));

/** El corte en que entra una compra: el primer día de corte en o después de su fecha. */
export function statementDateOf(date: string, statementDay: number): string {
  const inSameMonth = `${date.slice(0, 8)}${String(statementDay).padStart(2, "0")}`;
  return inSameMonth >= date ? inSameMonth : shiftStatementDate(inSameMonth, 1);
}

/** El último corte ya pasado. El de hoy no cuenta: todavía recibe compras. */
export const lastStatementDate = (today: string, statementDay: number): string =>
  shiftStatementDate(statementDateOf(today, statementDay), -1);

/** Cuántos días antes del corte se busca una compra que el banco pudo dejar para el siguiente. */
export const NEAR_STATEMENT_DAYS = 7;

/** Con 20 candidatas hay a lo más un millón de combinaciones: se prueban todas al instante. */
const MAX_COMBINED = 20;

/**
 * Las compras que suman exactamente `excessCents`: las menos posibles y, a igualdad, las más recientes. Vacío
 * si ninguna combinación da la cifra.
 */
export function suggestPurchases(
  purchases: readonly { id: string; date: string; cents: number }[],
  excessCents: number,
): string[] {
  const candidates = purchases
    .filter(({ cents }) => cents > 0 && cents <= excessCents)
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, MAX_COMBINED);

  /** Prueba en orden, así que lo primero que encuentra es lo más reciente. */
  function pick(size: number, target: number, from: number): string[] | undefined {
    if (size === 0) return target === 0 ? [] : undefined;
    for (let i = from; i <= candidates.length - size; i++) {
      const candidate = candidates[i];
      if (!candidate || candidate.cents > target) continue;
      const rest = pick(size - 1, target - candidate.cents, i + 1);
      if (rest) return [candidate.id, ...rest];
    }
    return undefined;
  }
  for (let size = 1; size <= candidates.length; size++) {
    const found = pick(size, excessCents, 0);
    if (found) return found;
  }
  return [];
}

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

/** Lo que se debe en total es `remainingCents − overpaidCents + afterCents`. */
export const cardStatementSchema = z.strictObject({
  date: localDateSchema,
  /** Lo que se debía al cierre. Negativo si ya había saldo a favor. */
  askedCents: z.int(),
  /** Pagos, devoluciones y ajustes a favor posteriores al corte. */
  paidCents: z.int(),
  /** Lo que falta pagar; nunca menos de cero. */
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
  /** El último ya pasado. `null` si la tarjeta no tiene día de corte. */
  currentStatement: cardStatementSchema.nullable(),
  nextStatement: z
    .strictObject({ date: localDateSchema, suggestedDueDate: localDateSchema })
    .nullable(),
});
export type Card = z.infer<typeof cardSchema>;
