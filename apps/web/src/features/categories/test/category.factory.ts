import type { Category } from "contract";

/** Una categoría de gasto que no es esencial. */
export const buildCategory = (
  change: Pick<Category, "id" | "name"> & Partial<Category>,
): Category => ({ kind: "expense", essential: false, archived: false, ...change });
