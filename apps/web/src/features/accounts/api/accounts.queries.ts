import { queryOptions } from "@tanstack/react-query";
import { localDate } from "contract";
import { api, send } from "@/core/http/client";

/** Todas las cuentas con su saldo, también las archivadas. Lo que se paga de cada tarjeta es el del día en que se pide. */
export const accountsQuery = queryOptions({
  queryKey: ["accounts"],
  queryFn: async () => {
    // Se guarda con qué día se pidió: la respuesta puede llegar ya pasada la medianoche.
    const today = localDate(new Date());
    const { accounts } = await (await send(api.accounts.$get({ query: { today } }))).json();
    return { today, accounts };
  },
  select: ({ accounts }) => accounts,
});
