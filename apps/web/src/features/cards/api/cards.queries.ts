import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** La tarjeta con su último corte ya pasado: cuál es depende del día. */
export const cardQuery = (id: string, today: string) =>
  queryOptions({
    queryKey: ["cards", id, today],
    queryFn: async () =>
      await (await send(api.cards[":id"].$get({ param: { id }, query: { today } }))).json(),
  });
