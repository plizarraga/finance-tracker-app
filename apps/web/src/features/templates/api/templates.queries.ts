import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** Todas las plantillas, sin orden: el orden depende del día y lo da `sortTemplates`. */
export const templatesQuery = queryOptions({
  queryKey: ["templates"],
  queryFn: async () => (await (await send(api.templates.$get())).json()).templates,
});
