import { queryOptions, useQuery } from "@tanstack/react-query";
import type { Movement, MovementType } from "contract";
import { useState } from "react";
import { api, send } from "@/core/http/client";
import type { AccountName } from "@/features/accounts/api/account-names";

const lastMovementQuery = (type: MovementType) =>
  queryOptions({
    queryKey: ["movements", "last", type],
    queryFn: async () => {
      const request = api.movements.$get({ query: { type, limit: "1" } });
      return (await (await send(request)).json()).movements[0] ?? null;
    },
  });

/** Se pide desde el botón que abre la captura, para que al entrar la cuenta ya esté. */
export const usePreparedAccounts = (type: MovementType) =>
  void useQuery({ ...lastMovementQuery(type), staleTime: 60_000 });

/**
 * Las cuentas del último movimiento de ese tipo o, si no sirven, la primera activa. Lo que ya se propuso no
 * cambia mientras la pantalla siga abierta.
 */
export function useProposedAccounts(type: MovementType, active: AccountName[], enabled: boolean) {
  const query = useQuery({
    ...lastMovementQuery(type),
    enabled,
    // Solo cuenta como vieja si después se registró o cambió algo: entonces sí se espera la nueva.
    staleTime: Infinity,
  });
  const isPending = query.isPending || (query.isStale && query.isFetching && !query.isRefetchError);
  const [seen, setSeen] = useState<Partial<Record<MovementType, Movement | null>>>({});
  if (enabled && !isPending && seen[type] === undefined) {
    setSeen({ ...seen, [type]: query.data ?? null });
  }
  const last = seen[type];
  if (!enabled || last === undefined) {
    return { accountId: "", toAccountId: "", isPending: enabled };
  }
  const isActive = (id: string | null | undefined) => active.some((account) => account.id === id);
  return {
    accountId: (isActive(last?.accountId) ? last?.accountId : active[0]?.id) ?? "",
    toAccountId: (isActive(last?.toAccountId) ? last?.toAccountId : null) ?? "",
    isPending: false,
  };
}
