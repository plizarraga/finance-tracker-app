import { queryOptions } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

export const passkeysQuery = queryOptions({
  queryKey: ["passkeys"],
  queryFn: async ({ signal }) =>
    (await (await send(api.passkeys.$get({}, { init: { signal } }))).json()).passkeys,
});
