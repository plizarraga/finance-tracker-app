import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** Los meses empezados o cerrados. Es corta: Cuentas la pide sin esperarla. */
export const closingListQuery = queryOptions({
  queryKey: ["closings", "list"],
  queryFn: async () => (await (await send(api.closings.$get())).json()).closings,
});

export const closingQuery = (month: string) =>
  queryOptions({
    queryKey: ["closings", "month", month],
    queryFn: async () => (await send(api.closings[":month"].$get({ param: { month } }))).json(),
  });
