import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import type { Account } from "contract";
import { accountsQuery } from "./accounts.queries.ts";

/** Una cuenta sin su dinero: lo único que se guarda en el teléfono. */
export type AccountName = Pick<Account, "id" | "name" | "archived">;

/** Lo guardado en el teléfono. Lo pone `app/saved-data.ts`; nunca se pide a la API. */
export const savedAccountNamesQuery = queryOptions<AccountName[]>({
  queryKey: ["account-names"],
  queryFn: skipToken,
  gcTime: Infinity,
});

/** Para elegir o nombrar una cuenta, sin esperar los saldos. */
export function useAccountNames() {
  const accounts = useQuery(accountsQuery);
  const saved = useQuery(savedAccountNamesQuery);
  return { ...accounts, data: accounts.data ?? saved.data };
}
