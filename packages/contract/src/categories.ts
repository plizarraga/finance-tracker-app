import { z } from "zod";
import { idSchema, newIdSchema } from "./ids.ts";

export const CATEGORY_KINDS = ["expense", "income"] as const;

const fields = z.strictObject({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(CATEGORY_KINDS),
  essential: z.boolean(),
});

export const createCategorySchema = fields.extend({
  id: newIdSchema,
  essential: fields.shape.essential.default(false),
});
export type NewCategory = z.infer<typeof createCategorySchema>;

/** `kind` no cambia: sus movimientos quedarían con una categoría de otro tipo. */
export const updateCategorySchema = fields.omit({ kind: true }).partial();
export type CategoryChange = z.infer<typeof updateCategorySchema>;

export const categorySchema = fields.extend({ id: idSchema, archived: z.boolean() });
export type Category = z.infer<typeof categorySchema>;

export const categoryListSchema = z.strictObject({ categories: z.array(categorySchema) });
