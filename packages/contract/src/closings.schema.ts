import { z } from "zod";
import { idSchema } from "./ids.schema.ts";
import { localDateSchema, todaySchema } from "./local-date.schema.ts";
import { centsSchema } from "./money.schema.ts";
import { movementSchema } from "./movements.schema.ts";

/** Mes `YYYY-MM`. */
export const monthSchema = z.string().refine((m) => localDateSchema.safeParse(`${m}-01`).success);

export const checkAccountSchema = z.strictObject({
  today: todaySchema,
  /** Lo que hay hoy en la cuenta. En crédito, el crédito disponible. */
  answeredCents: centsSchema,
  /** Los movimientos de la cuenta que el banco todavía no muestra. */
  pendingIds: z.array(idSchema).max(500).default([]),
});
export type AccountCheck = z.infer<typeof checkAccountSchema>;

export const closeMonthSchema = z.strictObject({ today: todaySchema });

/** Los montos son saldos: en crédito, negativo es lo que se debe. */
export const closingAccountSchema = z.strictObject({
  accountId: idSchema,
  answeredCents: z.int().nullable(),
  answeredDate: localDateSchema.nullable(),
  /** Lo que el banco aún no muestra. Sin respuesta en el mes, lo que sigue pendiente del cierre anterior. */
  pendingIds: z.array(idSchema),
  /** El último día en que cuadró en este cierre. No dice si cuadra ahora: eso es `isReconciled`. */
  reconciledDate: localDateSchema.nullable(),
  /** La respuesta guardada cuadraba al darla: si ahora hay diferencia, algo cambió después. */
  answerReconciled: z.boolean(),
  /** El saldo del banco según la respuesta. `null` sin respuesta, o en crédito sin límite. */
  bankCents: z.int().nullable(),
  /** El saldo de la app sin los movimientos pendientes. */
  expectedCents: z.int(),
  /** Banco − esperado: positivo si el banco tiene de más, cero si coinciden. */
  differenceCents: z.int().nullable(),
});
export type ClosingAccount = z.infer<typeof closingAccountSchema>;

/** Una fila por cuenta no archivada. En un mes cerrado, las que cuadraron al cerrarlo. */
export const closingSchema = z.strictObject({
  month: monthSchema,
  closedAt: z.int().nullable(),
  accounts: z.array(closingAccountSchema),
});
export type Closing = z.infer<typeof closingSchema>;

export const closingListSchema = z.strictObject({
  /** Los meses empezados o cerrados, del más reciente al más viejo. */
  closings: z.array(closingSchema.omit({ accounts: true })),
});

/** Qué puede explicar una diferencia y qué se haría con ello. Nada de esto se aplica solo. */
export const closingHintSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    /** Un pendiente que explica la diferencia: el banco ya lo muestra. */
    kind: z.literal("appeared"),
    movements: z.array(movementSchema),
    /** Quitarlo de `pendingIds`. */
    action: z.strictObject({ type: z.literal("unmark_pending"), movementId: idSchema }),
  }),
  z.strictObject({
    kind: z.literal("duplicate"),
    /** Los dos que se parecen; se sugiere quitar el que se registró después. */
    movements: z.array(movementSchema),
    action: z.strictObject({ type: z.literal("delete"), movementId: idSchema }),
  }),
  z.strictObject({
    kind: z.literal("other_account"),
    movements: z.array(movementSchema),
    /** Poner esta cuenta en `field` del movimiento. */
    action: z.strictObject({
      type: z.literal("move"),
      movementId: idSchema,
      field: z.enum(["accountId", "toAccountId"]),
      accountId: idSchema,
    }),
  }),
  z.strictObject({
    kind: z.literal("in_transit"),
    movements: z.array(movementSchema),
    /** Agregarlo a `pendingIds`. */
    action: z.strictObject({ type: z.literal("mark_pending"), movementId: idSchema }),
  }),
  z.strictObject({
    kind: z.literal("yield"),
    /** El rendimiento anterior, si hay. */
    movements: z.array(movementSchema),
    /** El ingreso por registrar en `/movements` si la persona lo confirma. */
    action: z.strictObject({
      type: z.literal("create_income"),
      cents: z.int(),
      accountId: idSchema,
      /** `null` si no hay un rendimiento anterior o su categoría está archivada. */
      categoryId: idSchema.nullable(),
      name: z.string(),
      date: localDateSchema,
    }),
    /** Lo que suele dar. `null` con menos de tres anteriores. */
    usualCents: z.int().nullable(),
    /** Más del doble o menos de la mitad de lo que suele dar. */
    unusual: z.boolean(),
  }),
]);
export type ClosingHint = z.infer<typeof closingHintSchema>;

export const accountCheckResultSchema = z.strictObject({
  account: closingAccountSchema,
  /** De la más a la menos probable. Vacío si cuadra. */
  hints: z.array(closingHintSchema),
});
export type AccountCheckResult = z.infer<typeof accountCheckResultSchema>;
