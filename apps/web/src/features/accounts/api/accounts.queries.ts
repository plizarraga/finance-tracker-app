import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** Todas las cuentas con su saldo, también las archivadas. */
export const accountsQuery = queryOptions({
  queryKey: ["accounts"],
  queryFn: async () => (await (await send(api.accounts.$get())).json()).accounts,
});
