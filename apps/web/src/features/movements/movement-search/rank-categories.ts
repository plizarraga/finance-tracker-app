import type { Category, MovementTotal } from "contract";

/** Las no archivadas: primero las que tienen más movimientos en `usage` y el resto por nombre. */
export function rankCategories(categories: Category[], usage: MovementTotal[]): Category[] {
  const counts = new Map(usage.map(({ key, count }) => [key, count]));
  const countOf = (category: Category) => counts.get(category.id) ?? 0;
  return categories
    .filter((category) => !category.archived)
    .toSorted((a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, "es"));
}
