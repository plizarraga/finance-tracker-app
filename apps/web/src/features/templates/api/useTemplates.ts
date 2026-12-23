import { useQuery } from "@tanstack/react-query";
import { sortTemplates } from "contract";
import { useMemo } from "react";
import { useNoticeState } from "@/core/notice/ActionNoticeProvider";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { templatesQuery } from "./templates.queries.ts";

/** Las plantillas en su orden y los nombres de sus cuentas. No se mueven a medio registro. */
export function useTemplates(today: string) {
  const query = useQuery(templatesQuery);
  const accounts = useAccountNames();
  const { isHolding } = useNoticeState();
  const sorted = useMemo(() => query.data && sortTemplates(query.data, today), [query.data, today]);
  const names = useMemo(
    () => new Map(accounts.data?.map(({ id, name }) => [id, name])),
    [accounts.data],
  );
  const templates = useFrozen(sorted, isHolding);
  return {
    templates: accounts.data && templates,
    /** «Nómina», o «Nómina a Efectivo» en una transferencia. */
    placeOf: ({ accountId, toAccountId }: { accountId: string; toAccountId: string | null }) =>
      [accountId, toAccountId].flatMap((id) => (id && names.get(id)) || []).join(" a "),
    ...combineQueries([query, accounts]),
  };
}
