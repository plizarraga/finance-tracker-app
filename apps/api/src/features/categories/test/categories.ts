import { type Category, type CategoryChange, categoryListSchema } from "contract";
import type { CategoryBody } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

/** Las categorías de una persona, por la API. */
export const createCategories = ({ call }: TestClient) => ({
  create: (body: CategoryBody) => call<Category>("POST", "/categories", body),
  edit: (id: string, change: CategoryChange) =>
    call<Category>("PATCH", `/categories/${id}`, change),
  archive: (id: string) => call<Category>("POST", `/categories/${id}/archive`),
  restore: (id: string) => call<Category>("POST", `/categories/${id}/restore`),
  list: async () => categoryListSchema.parse((await call("GET", "/categories")).body).categories,
});
