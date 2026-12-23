import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { namesOf } from "../utils/describe-movement.ts";

/** Los nombres de cuentas y categorías, cuando ya llegaron las dos listas. */
export function useNames() {
  const accounts = useQuery(accountsQuery);
  const categories = useQuery(categoriesQuery);
  const names = useMemo(
    () => accounts.data && categories.data && namesOf(accounts.data, categories.data),
    [accounts.data, categories.data],
  );
  return { names, queries: [accounts, categories] };
}
