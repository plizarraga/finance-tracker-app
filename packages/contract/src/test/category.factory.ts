import type { z } from "zod";
import type { createCategorySchema } from "../categories.schema.ts";
import { uniqueName } from "./unique-name.ts";

/** Lo que se manda al crear una categoría. */
export type CategoryBody = z.input<typeof createCategorySchema>;

export const buildNewCategory = (change: Partial<CategoryBody> = {}): CategoryBody => ({
  name: uniqueName(),
  kind: "expense",
  ...change,
});
