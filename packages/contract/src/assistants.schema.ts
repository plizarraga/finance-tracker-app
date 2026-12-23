import { z } from "zod";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_CHANGE_PAGE_SIZE,
  isTimeZone,
  MAX_ASSISTANT_NAME_LENGTH,
  TOKEN_TERMS,
} from "./assistants.ts";
import { idSchema, newIdSchema } from "./ids.schema.ts";
import { movementSchema } from "./movements.schema.ts";

const name = z.string().trim().min(1).max(MAX_ASSISTANT_NAME_LENGTH);
const timeZone = z.string().max(60).refine(isTimeZone);
const expiresInDays = z.literal(TOKEN_TERMS);

/** Empieza sin permiso de registrar: se le da después, a propósito. */
export const createAssistantSchema = z.strictObject({
  id: newIdSchema,
  name,
  timeZone,
  expiresInDays,
});
export type NewAssistant = z.infer<typeof createAssistantSchema>;

export const updateAssistantSchema = z.strictObject({ name, canRecord: z.boolean() }).partial();
export type AssistantChange = z.infer<typeof updateAssistantSchema>;

/** `tokenVersion` es la del token que se reemplaza. */
export const changeTokenSchema = z.strictObject({
  tokenVersion: z.int().positive(),
  expiresInDays,
});
export type ChangeToken = z.infer<typeof changeTokenSchema>;

export const assistantSchema = z.strictObject({
  id: idSchema,
  name: z.string(),
  canRecord: z.boolean(),
  /** De aquí sale «hoy» cuando el asistente no dice la fecha. */
  timeZone: z.string(),
  createdAt: z.int(),
  /** Aproximado: se guarda a lo más una vez por hora. */
  lastUsedAt: z.int().nullable(),
  /** Sube con cada token nuevo. Quien lo cambia manda la que vio. */
  tokenVersion: z.int(),
  /** El plazo elegido. Al cambiar el token vuelve a contar. */
  expiresInDays,
  /** Desde ese instante el token ya no entra. */
  expiresAt: z.int().nullable(),
  /** Uno desconectado se conserva: sus movimientos lo nombran. */
  revokedAt: z.int().nullable(),
});
export type Assistant = z.infer<typeof assistantSchema>;

export const assistantListSchema = z.strictObject({ assistants: z.array(assistantSchema) });

export const createdAssistantSchema = z.strictObject({
  assistant: assistantSchema,
  /** Se ve solo esta vez. `null` si el alta es repetida: la base no lo guarda y ya no se puede mostrar. */
  token: z.string().nullable(),
});
export type CreatedAssistant = z.infer<typeof createdAssistantSchema>;

export const listAssistantChangesSchema = z.strictObject({
  /** Sin él vienen los de todos, también los desconectados. */
  assistantId: idSchema.optional(),
  /** El `nextCursor` de la página anterior: `createdAt,id`. */
  cursor: z
    .string()
    .regex(/^\d{1,15},[^,]+$/)
    .refine((value) => idSchema.safeParse(value.split(",")[1]).success)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(ASSISTANT_CHANGE_PAGE_SIZE),
});
export type AssistantChangesQuery = z.infer<typeof listAssistantChangesSchema>;

/** Un movimiento en un momento: antes o después de lo que hizo el asistente. */
export const movementSnapshotSchema = movementSchema.omit({
  id: true,
  source: true,
  createdAt: true,
  updatedAt: true,
});
export type MovementSnapshot = z.infer<typeof movementSnapshotSchema>;

export const assistantMovementChangeSchema = z.strictObject({
  id: idSchema,
  assistantId: idSchema,
  assistantName: z.string(),
  action: z.enum(ASSISTANT_ACTIONS),
  /** Puede ya no existir: la persona lo borró o el cambio se deshizo. */
  movementId: idSchema,
  /** `null` en un alta. */
  before: movementSnapshotSchema.nullable(),
  after: movementSnapshotSchema,
  createdAt: z.int(),
  undoneAt: z.int().nullable(),
});
export type AssistantMovementChange = z.infer<typeof assistantMovementChangeSchema>;

export const assistantChangePageSchema = z.strictObject({
  changes: z.array(assistantMovementChangeSchema),
  nextCursor: z.string().nullable(),
});
export type AssistantChangePage = z.infer<typeof assistantChangePageSchema>;
