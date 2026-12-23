import type { Category } from "contract";
import { SETTINGS_PATH } from "@/features/settings/settings-path";

export const NEW_CATEGORY_PATH = `${SETTINGS_PATH}/categorias/nueva`;
export const newCategoryPath = (kind: Category["kind"]) => `${NEW_CATEGORY_PATH}?kind=${kind}`;
export const categoryPath = (id: string) => `${SETTINGS_PATH}/categorias/${id}`;
