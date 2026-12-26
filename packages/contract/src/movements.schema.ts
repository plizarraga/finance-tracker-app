import { z } from "zod";
import { idSchema, newIdSchema } from "./ids.schema.ts";
import { localDateSchema } from "./local-date.schema.ts";
import { centsSchema } from "./money.schema.ts";
import { MAX_CENTS } from "./money.ts";
import {
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MOVEMENT_PAGE_SIZE,
  MOVEMENT_TYPES,
  TOTAL_GROUPS,
} from "./movements.ts";

const common = {
  date: localDateSchema,
  accountId: idSchema,
  name: z.string().trim().max(MAX_NAME_LENGTH).default(""),
  note: z.string().trim().max(MAX_NOTE_LENGTH).default(""),
};
const amount = z.int().min(1).max(MAX_CENTS);

const expense = z.strictObject({
  type: z.literal("expense"),
  cents: amount,
  categoryId: idSchema,
  ...common,
});
const income = z.strictObject({
  type: z.literal("income"),
  cents: amount,
  categoryId: idSchema,
  ...common,
});
const transfer = z.strictObject({
  type: z.literal("transfer"),
  cents: amount,
  toAccountId: idSchema,
  ...common,
});
const importedAdjustment = z.strictObject({
  type: z.literal("adjustment"),
  /** Con signo: lo que hay que sumarle al saldo para que cuadre. */
  cents: centsSchema.refine((cents) => cents !== 0),
  ...common,
});
/** Lo que se ajusta en la app dice por qué. */
const adjustment = importedAdjustment.extend({
  note: z.string().trim().min(1).max(MAX_NOTE_LENGTH),
});

/** Editar manda el movimiento completo, igual que crear. */
export const updateMovementSchema = z.discriminatedUnion("type", [
  expense,
  income,
  transfer,
  adjustment,
]);
export type MovementInput = z.infer<typeof updateMovementSchema>;

/** Lo que trae la importación: en Notion, los ajustes no llevaban motivo. */
export const importedMovementSchema = z.discriminatedUnion("type", [
  expense,
  income,
  transfer,
  importedAdjustment,
]);

const forCreate = {
  id: newIdSchema,
  /** Devuelve uno recién borrado: acepta lo que se archivó mientras tanto. Un alta normal, no. */
  restore: z.boolean().optional(),
};
const fromTemplate = {
  ...forCreate,
  /** Si la plantilla ya no existe, el movimiento se guarda sin ella. */
  templateId: idSchema.optional(),
  /** La fecha que tocaba, no la del registro. Cada una se registra una sola vez por plantilla. */
  templateDueDate: localDateSchema.optional(),
};
const fromCard = {
  ...fromTemplate,
  /** Solo al restaurar: el corte al que se había pasado la compra. Si ya no es el siguiente al suyo, no se guarda. */
  statementDate: localDateSchema.optional(),
};
export const createMovementSchema = z
  .discriminatedUnion("type", [
    expense.extend(fromCard),
    income.extend(fromTemplate),
    transfer.extend(fromCard),
    adjustment.extend(forCreate),
  ])
  .refine(
    (m) => !("statementDate" in m && m.statementDate) || (m.restore && m.statementDate > m.date),
  )
  .refine((m) => m.type === "adjustment" || !m.templateDueDate || Boolean(m.templateId));
export type NewMovement = z.infer<typeof createMovementSchema>;

export const movementSchema = z.strictObject({
  id: idSchema,
  type: z.enum(MOVEMENT_TYPES),
  date: localDateSchema,
  cents: z.int(),
  accountId: idSchema,
  toAccountId: idSchema.nullable(),
  categoryId: idSchema.nullable(),
  name: z.string(),
  note: z.string(),
  /** De dónde vino: `app` o `import`. Es texto abierto para poder sumar otros orígenes. */
  source: z.string(),
  /** Puede ser de una plantilla ya borrada. */
  templateId: idSchema.nullable(),
  templateDueDate: localDateSchema.nullable(),
  /** El corte en que entró una compra con tarjeta, solo si no es el que le toca por su fecha. */
  statementDate: localDateSchema.nullable(),
  createdAt: z.int(),
  updatedAt: z.int(),
});
export type Movement = z.infer<typeof movementSchema>;

const filters = z.strictObject({
  type: z.enum(MOVEMENT_TYPES).optional(),
  /** Como origen o como destino. */
  accountId: idSchema.optional(),
  categoryId: idSchema.optional(),
  /** Varias palabras: todas deben aparecer. El tope deja la consulta lejos de los 100 parámetros de D1. */
  q: z.string().max(100).optional(),
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
});
export type MovementFilters = z.infer<typeof filters>;

export const listMovementsSchema = filters.extend({
  /** El `nextCursor` de la página anterior: `date,createdAt,id`. */
  cursor: z
    .string()
    .refine((value) => {
      const [date, createdAt = "", lastId, ...rest] = value.split(",");
      return (
        rest.length === 0 &&
        localDateSchema.safeParse(date).success &&
        /^\d{1,15}$/.test(createdAt) &&
        idSchema.safeParse(lastId).success
      );
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(MOVEMENT_PAGE_SIZE),
});
export type MovementListQuery = z.infer<typeof listMovementsSchema>;

export const movementPageSchema = z.strictObject({
  movements: z.array(movementSchema),
  nextCursor: z.string().nullable(),
});
export type MovementPage = z.infer<typeof movementPageSchema>;

export const movementTotalsQuerySchema = filters.extend({
  groupBy: z.enum(TOTAL_GROUPS).default("none"),
});
export type MovementTotalsQuery = z.infer<typeof movementTotalsQuerySchema>;

/** Lo que se baja como archivo es lo mismo que se filtra en la lista, pero completo. */
export const exportMovementsSchema = filters;

export const movementTotalSchema = z.strictObject({
  type: z.enum(MOVEMENT_TYPES),
  /** Mes `YYYY-MM`, categoría o cuenta de origen, según `groupBy`. `null` si ese tipo no lo tiene. */
  key: z.string().nullable(),
  /** Solo al agrupar por cuenta y en transferencias: así cada una cuenta una vez y se sabe hacia dónde fue. */
  toAccountId: idSchema.nullable(),
  cents: z.int(),
  count: z.int(),
  averageCents: z.int(),
});
export type MovementTotal = z.infer<typeof movementTotalSchema>;

export const movementTotalsSchema = z.strictObject({ totals: z.array(movementTotalSchema) });
