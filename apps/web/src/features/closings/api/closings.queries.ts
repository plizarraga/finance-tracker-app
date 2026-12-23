import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** Los meses empezados o cerrados, sin sus cuentas. */
export const closingsQuery = queryOptions({
  queryKey: ["closings"],
  queryFn: async () => (await (await send(api.closings.$get())).json()).closings,
});
