import { MOVEMENT_PAGE_SIZE, type Movement, type MovementFilters, type TotalGroup } from "contract";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

const FRESH_MS = 60_000;
/** Lo ya cargado se guarda media hora: volver a una lista larga no la empieza de nuevo. */
const KEEP_MS = 30 * 60_000;

/** Los movimientos por páginas, del más nuevo al más viejo. */
export const movementPagesQuery = (filters: MovementFilters = {}) =>
  infiniteQueryOptions({
    queryKey: ["movements", "pages", filters],
    queryFn: async ({ pageParam: cursor, signal }) => {
      const query = { ...filters, cursor, limit: String(MOVEMENT_PAGE_SIZE) };
      const request = api.movements.$get({ query }, { init: { signal } });
      return (await send(request)).json();
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
    staleTime: FRESH_MS,
    gcTime: KEEP_MS,
  });

/** Todos los de una cuenta desde ese día, del más nuevo al más viejo: son los de uno o dos meses. */
export const accountMovementsQuery = (accountId: string, from: string) =>
  queryOptions({
    queryKey: ["movements", "account", accountId, from],
    queryFn: async ({ signal }) => {
      const movements: Movement[] = [];
      let cursor: string | undefined;
      do {
        const query = { accountId, from, cursor, limit: "100" };
        const request = api.movements.$get({ query }, { init: { signal } });
        const page = await (await send(request)).json();
        movements.push(...page.movements);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return movements;
    },
    staleTime: FRESH_MS,
  });

/** Cuánto suman, por tipo. Toda suma de la app sale de aquí. */
export const movementTotalsQuery = (filters: MovementFilters, groupBy: TotalGroup = "none") =>
  queryOptions({
    queryKey: ["movements", "totals", groupBy, filters],
    queryFn: async ({ signal }) => {
      const request = api.movements.totals.$get(
        { query: { ...filters, groupBy } },
        { init: { signal } },
      );
      return (await (await send(request)).json()).totals;
    },
    staleTime: FRESH_MS,
    gcTime: KEEP_MS,
  });
