import type { Category } from "contract";

export const KIND_LABELS: Record<Category["kind"], string> = {
  expense: "Categoría de gasto",
  income: "Categoría de ingreso",
};
