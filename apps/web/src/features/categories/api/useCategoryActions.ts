import { useQueryClient } from "@tanstack/react-query";
import type { Category } from "contract";
import { api, send } from "@/core/http/client";
import { createOrEdit } from "@/shared/utils/create-or-edit";
import { categoriesQuery } from "./categories.queries.ts";

export type CategoryContent = Pick<Category, "name" | "essential">;

/** Lo que cambia una categoría. Cada acción termina con la lista de categorías ya al día. */
export function useCategoryActions() {
  const queryClient = useQueryClient();

  async function refresh() {
    // La búsqueda encuentra los movimientos por el nombre de su categoría. Se piden cuando se vuelvan a ver.
    void queryClient.invalidateQueries({ queryKey: ["movements"] });
    await queryClient.invalidateQueries({ queryKey: categoriesQuery.queryKey });
  }

  const patch = (id: string, json: CategoryContent) =>
    send(api.categories[":id"].$patch({ param: { id }, json }));

  return {
    create: async (id: string, kind: Category["kind"], content: CategoryContent) => {
      await createOrEdit(
        () => send(api.categories.$post({ json: { id, kind, ...content } })),
        () => patch(id, content),
      );
      await refresh();
    },
    edit: async (id: string, content: CategoryContent) => {
      await patch(id, content);
      await refresh();
    },
    setArchived: async (id: string, archived: boolean) => {
      const { archive, restore } = api.categories[":id"];
      await send((archived ? archive : restore).$post({ param: { id } }));
      await refresh();
    },
  };
}
