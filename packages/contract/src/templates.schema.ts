import { z } from "zod";
import { idSchema, newIdSchema } from "./ids.schema.ts";
import { localDateSchema } from "./local-date.schema.ts";
import { MAX_CENTS } from "./money.ts";
import { MAX_NAME_LENGTH, MAX_NOTE_LENGTH } from "./movements.ts";
import { MAX_NEXT_DATE, MAX_REPEAT_MONTHS, MIN_NEXT_DATE, TEMPLATE_TYPES } from "./templates.ts";

const scheduledDate = localDateSchema.refine(
  (date) => date >= MIN_NEXT_DATE && date <= MAX_NEXT_DATE,
);

const common = {
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  /** Sin monto, la app pide la cifra al registrar. */
  cents: z.int().min(1).max(MAX_CENTS).nullable().default(null),
  accountId: idSchema,
  note: z.string().trim().max(MAX_NOTE_LENGTH).default(""),
  pinned: z.boolean().default(false),
  /** Cada cuántos meses toca; 12 es cada año. Va junto con `nextDate` o no va. */
  repeatMonths: z.int().min(1).max(MAX_REPEAT_MONTHS).nullable().default(null),
  nextDate: scheduledDate.nullable().default(null),
};

const expense = z.strictObject({ type: z.literal("expense"), categoryId: idSchema, ...common });
const income = z.strictObject({ type: z.literal("income"), categoryId: idSchema, ...common });
const transfer = z.strictObject({ type: z.literal("transfer"), toAccountId: idSchema, ...common });

const hasWholeSchedule = (template: { repeatMonths: number | null; nextDate: string | null }) =>
  (template.repeatMonths === null) === (template.nextDate === null);

/** Editar manda la plantilla completa, igual que crear. */
export const updateTemplateSchema = z
  .discriminatedUnion("type", [expense, income, transfer])
  .refine(hasWholeSchedule);
export type TemplateInput = z.infer<typeof updateTemplateSchema>;

const id = { id: newIdSchema };
export const createTemplateSchema = z
  .discriminatedUnion("type", [expense.extend(id), income.extend(id), transfer.extend(id)])
  .refine(hasWholeSchedule);
export type NewTemplate = z.infer<typeof createTemplateSchema>;

/** `dueDate` es la fecha que la persona ve al saltarla: si ya no es la siguiente, no se salta nada. */
export const skipTemplateSchema = z.strictObject({ dueDate: localDateSchema });

export const templateSchema = z.strictObject({
  id: idSchema,
  type: z.enum(TEMPLATE_TYPES),
  name: z.string(),
  cents: z.int().nullable(),
  accountId: idSchema,
  toAccountId: idSchema.nullable(),
  categoryId: idSchema.nullable(),
  note: z.string(),
  pinned: z.boolean(),
  lastUsedAt: z.int().nullable(),
  repeatMonths: z.int().nullable(),
  /** El día elegido, aunque el mes de `nextDate` no lo tenga: «cada mes, el 31». Lo deduce el servidor. */
  anchorDay: z.int().nullable(),
  nextDate: localDateSchema.nullable(),
});
export type Template = z.infer<typeof templateSchema>;

export const templateListSchema = z.strictObject({ templates: z.array(templateSchema) });
