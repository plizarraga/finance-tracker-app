import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { ASSISTANT_CHANGE_PAGE_SIZE } from "contract";
import { api, send } from "@/core/http/client";

/** Todos los asistentes, también los desconectados. */
export const assistantsQuery = queryOptions({
  queryKey: ["assistants", "list"],
  queryFn: async () => (await (await send(api.assistants.$get())).json()).assistants,
});

/** Lo que han hecho, de lo más nuevo a lo más viejo. Sin `assistantId`, lo de todos. */
export const assistantChangesQuery = (assistantId?: string) =>
  infiniteQueryOptions({
    queryKey: ["assistants", "changes", assistantId ?? "all"],
    queryFn: async ({ pageParam: cursor, signal }) => {
      const query = { assistantId, cursor, limit: String(ASSISTANT_CHANGE_PAGE_SIZE) };
      const request = api.assistants.changes.$get({ query }, { init: { signal } });
      return (await send(request)).json();
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor,
  });
