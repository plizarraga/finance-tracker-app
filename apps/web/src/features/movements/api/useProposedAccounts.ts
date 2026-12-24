import { queryOptions, useQuery } from "@tanstack/react-query";
import type { MovementType } from "contract";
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

type Proposal = { accountId: string; toAccountId: string };

/**
 * Las cuentas del último movimiento de ese tipo o, si no sirven, la primera activa. Lo que ya se propuso no
 * cambia por otra mientras la pantalla siga abierta: si se archiva, hay que elegir.
 */
export function useProposedAccounts(type: MovementType, active: AccountName[], enabled: boolean) {
  const { data, isPending, isStale, isFetching } = useQuery({
    ...lastMovementQuery(type),
    enabled,
    // Solo cuenta como vieja si después se registró o cambió algo: entonces sí se espera la nueva.
    staleTime: Infinity,
  });
  const [proposals, setProposals] = useState<Partial<Record<MovementType, Proposal>>>({});
  const activeId = (id: string | null | undefined) =>
    active.find((account) => account.id === id)?.id ?? "";

  const isWaiting = isPending || (isStale && isFetching);
  const first = active[0];
  if (enabled && !isWaiting && first && !proposals[type]) {
    const proposal = {
      accountId: activeId(data?.accountId) || first.id,
      toAccountId: activeId(data?.toAccountId),
    };
    setProposals({ ...proposals, [type]: proposal });
  }
  const proposal = enabled ? proposals[type] : undefined;
  return {
    accountId: activeId(proposal?.accountId),
    toAccountId: activeId(proposal?.toAccountId),
    isPending: enabled && !proposal && isWaiting,
  };
}
