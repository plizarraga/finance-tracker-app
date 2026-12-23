import { queryOptions, useQuery } from "@tanstack/react-query";
import type { MovementType } from "contract";
import { api, send } from "@/core/http/client";
import type { AccountName } from "@/features/accounts/api/account-names";

const lastMovementQuery = (type: MovementType) =>
  queryOptions({
    queryKey: ["movements", "last", type],
    queryFn: async () => {
      const request = api.movements.$get({ query: { type, limit: "1" } });
      return (await (await send(request)).json()).movements[0] ?? null;
    },
    // Regresar a la app no debe cambiar la cuenta que ya se vio.
    refetchOnWindowFocus: false,
  });

/** Las cuentas del último movimiento de ese tipo o, si no sirven, la primera activa. */
export function useProposedAccounts(type: MovementType, active: AccountName[], enabled: boolean) {
  const { data: last, isPending } = useQuery({ ...lastMovementQuery(type), enabled });
  const isActive = (id: string | null | undefined) => active.some((account) => account.id === id);
  // Mientras no se sabe no se propone ninguna: cambiaría a la vista.
  if (!enabled || isPending) return { accountId: "", toAccountId: "" };
  return {
    accountId: (isActive(last?.accountId) ? last?.accountId : active[0]?.id) ?? "",
    toAccountId: (isActive(last?.toAccountId) ? last?.toAccountId : null) ?? "",
  };
}
