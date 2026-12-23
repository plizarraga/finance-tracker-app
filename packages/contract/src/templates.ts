import { z } from "zod";
import { idSchema, newIdSchema } from "./ids.ts";
import { localDateSchema } from "./local-date.ts";
import { MAX_CENTS } from "./money.ts";

export const TEMPLATE_TYPES = ["expense", "income", "transfer"] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

/** El tope deja lejos el año 9999, donde las fechas dejan de caber en `YYYY-MM-DD`. */
const scheduledDate = localDateSchema.refine((date) => date >= "2000-01-01" && date < "2200-01-01");

const common = {
  name: z.string().trim().min(1).max(120),
  /** Sin monto, la app pide la cifra al registrar. */
  cents: z.int().min(1).max(MAX_CENTS).nullable().default(null),
  accountId: idSchema,
  note: z.string().trim().max(500).default(""),
  pinned: z.boolean().default(false),
  /** Cada cuántos meses toca; 12 es cada año. Va junto con `nextDate` o no va. */
  repeatMonths: z.int().min(1).max(120).nullable().default(null),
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

/**
 * La fecha que sigue a `dueDate`, la que tocaba y no la del registro. Cae en `anchorDay` o, si el mes no lo
 * tiene, en su último día. La API la calcula también en SQL (`template-schedule.ts`); un test las compara.
 */
export function nextDueDate(dueDate: string, repeatMonths: number, anchorDay: number): string {
  const [year = 0, month = 0] = dueDate.split("-").map(Number);
  const monthIndex = month - 1 + repeatMonths;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, monthIndex, Math.min(anchorDay, lastDay)));
  return next.toISOString().slice(0, 10);
}

/**
 * Primero lo que toca hoy o está atrasado, de lo más atrasado a lo más nuevo; luego lo fijado, lo usado más
 * recientemente y el nombre. `today` es el día local de la persona: el servidor no lo sabe.
 */
export function sortTemplates(templates: readonly Template[], today: string): Template[] {
  const dueDate = ({ nextDate }: Template) =>
    nextDate !== null && nextDate <= today ? nextDate : "9999-12-31";
  return templates.toSorted(
    (a, b) =>
      dueDate(a).localeCompare(dueDate(b)) ||
      Number(b.pinned) - Number(a.pinned) ||
      (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
      a.name.localeCompare(b.name, "es"),
  );
}
