import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useToday } from "@/shared/hooks/useToday";
import { accountsQuery } from "./accounts.queries.ts";

/** Las cuentas con lo que hoy toca pagar de cada tarjeta: si cambia el día, se piden otra vez. */
export function useAccountsToday() {
  const today = useToday();
  const query = useQuery({ ...accountsQuery, select: (asked) => asked });
  const { data, error, isFetching, refetch } = query;
  const isFromAnotherDay = data !== undefined && data.today !== today;
  useEffect(() => {
    if (isFromAnotherDay) void refetch();
  }, [isFromAnotherDay, refetch]);
  return { data: data?.accounts, error, isFetching, refetch };
}
