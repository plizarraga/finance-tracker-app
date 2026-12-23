import { createCategorySchema, updateCategorySchema } from "contract";
import { signedInApi } from "@/test/signed-in-api";
import { type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { categoryPath } from "../category-paths.ts";
import { buildCategory } from "./category.factory.ts";

const FOOD = buildCategory({ id: testId(1), name: "Comida", essential: true });
const PAY = buildCategory({ id: testId(2), name: "Sueldo", kind: "income" });
const OLD = buildCategory({ id: testId(3), name: "Vieja", archived: true });

export const EDIT_FOOD = categoryPath(FOOD.id);
export const EDIT_OLD = categoryPath(OLD.id);
export const ARCHIVE_FOOD = `POST /categories/${FOOD.id}/archive`;
export const RESTORE_OLD = `POST /categories/${OLD.id}/restore`;

/** Comida, Sueldo y Vieja, que está archivada. `answers` es lo que responde, y se cambia a media prueba. */
export function categoryApi() {
  const answers: Record<"edit" | "archive", Handler> = { edit: () => ({}), archive: () => ({}) };
  const created: unknown[] = [];
  const edited: unknown[] = [];
  const requests = stubApi({
    ...signedInApi({ categories: () => [FOOD, PAY, OLD] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "POST /categories": (_query, body) => {
      created.push(createCategorySchema.parse(body));
      return {};
    },
    [`PATCH /categories/${FOOD.id}`]: (query, body, id) => {
      edited.push(updateCategorySchema.parse(body));
      return answers.edit(query, body, id);
    },
    [ARCHIVE_FOOD]: (...sent) => answers.archive(...sent),
    [RESTORE_OLD]: () => ({}),
  });
  return { requests, answers, created, edited };
}
