import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** Todas las categorías, también las archivadas. */
export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  queryFn: async () => (await (await send(api.categories.$get())).json()).categories,
});
