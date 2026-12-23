import type { D1Database } from "@cloudflare/workers-types";
import type { Category, CategoryChange, NewCategory } from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import { categoryNameTaken, categoryNotFound } from "./category-errors.ts";
import { insertCategory, updateCategoryArchived, updateCategory } from "./categories.repository.ts";

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createCategory(
  db: D1Database,
  userId: string,
  input: NewCategory,
): Promise<{ created: boolean; category: Category }> {
  const { id = crypto.randomUUID(), ...content } = input;
  const { written, current } = await insertCategory(db, userId, id, content);
  if (!current) throw categoryNameTaken();
  const same = Object.entries(content).every(
    ([key, value]) => current[key as keyof Category] === value,
  );
  if (!written && !same) throw idAlreadyUsed();
  return { created: written, category: current };
}

export async function editCategory(
  db: D1Database,
  userId: string,
  id: string,
  change: CategoryChange,
): Promise<Category> {
  const { written, current } = await updateCategory(db, userId, id, change);
  if (!current) throw categoryNotFound();
  if (!written) throw categoryNameTaken();
  return current;
}

export async function setCategoryArchived(
  db: D1Database,
  userId: string,
  id: string,
  archived: boolean,
): Promise<Category> {
  const category = await updateCategoryArchived(db, userId, id, archived);
  if (!category) throw categoryNotFound();
  return category;
}
