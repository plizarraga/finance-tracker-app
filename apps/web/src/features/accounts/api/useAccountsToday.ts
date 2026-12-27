import { useQuery } from "@tanstack/react-query";
import { localDate } from "contract";
import { useEffect } from "react";
import { useToday } from "@/shared/hooks/useToday";
import { accountsQuery } from "./accounts.queries.ts";

/** Las cuentas con lo que hoy toca pagar de cada tarjeta: si cambia el día, se piden otra vez. */
export function useAccountsToday() {
  const today = useToday();
  const query = useQuery(accountsQuery);
  const { data, dataUpdatedAt, refetch } = query;
  const isFromAnotherDay = data !== undefined && localDate(new Date(dataUpdatedAt)) !== today;
  useEffect(() => {
    if (isFromAnotherDay) void refetch();
  }, [isFromAnotherDay, refetch]);
  return query;
}
