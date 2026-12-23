import { queryOptions } from "@tanstack/react-query";
import type { Movement } from "contract";
import { api, send } from "@/core/http/client";

/**
 * Los movimientos que se apartaron en una cuenta. Un cheque puede tardar meses en cobrarse, así que se buscan del
 * más nuevo al más viejo hasta encontrarlos todos: el que no aparece ya no está en la cuenta.
 */
export const pendingMovementsQuery = (
  { accountId, openingDate }: { accountId: string; openingDate: string },
  pendingIds: string[],
) =>
  queryOptions({
    queryKey: ["movements", "pending", accountId, openingDate, pendingIds],
    queryFn: async ({ signal }) => {
      const found: Movement[] = [];
      let cursor: string | undefined;
      do {
        const query = { accountId, from: openingDate, cursor, limit: "100" };
        const request = api.movements.$get({ query }, { init: { signal } });
        const page = await (await send(request)).json();
        found.push(...page.movements.filter(({ id }) => pendingIds.includes(id)));
        cursor = page.nextCursor ?? undefined;
      } while (cursor && found.length < pendingIds.length);
      return found;
    },
  });
