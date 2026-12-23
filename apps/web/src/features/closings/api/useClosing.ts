import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Account, Closing, ClosingAccount } from "contract";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { visibleAccounts } from "@/features/accounts/visible-accounts";
import { useIsChanging } from "@/features/movements/api/movement-writes";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import type { CheckKey } from "./closing-writes.ts";
import { closingQuery } from "./closings.queries.ts";

/** Una cuenta del cierre: sus datos y cómo va. */
export type ClosingRow = ClosingAccount & { account: Account };

export type ClosingView = {
  month: string;
  closing: Closing;
  /** En el mismo orden que en Cuentas. */
  rows: ClosingRow[];
  today: string;
  /** Ya cuenta el último cambio. Mientras no, no se propone nada: se corregiría dos veces lo mismo. */
  isConfirmed: boolean;
  /** Por qué no se pudo volver a leer, con cómo reintentar. */
  refresh: { error: unknown; isRetrying: boolean; onRetry: () => void };
};

export const checkKey = (
  { month, today }: Pick<ClosingView, "month" | "today">,
  { account }: Pick<ClosingRow, "account">,
): CheckKey => ({ month, accountId: account.id, openingDate: account.openingDate, today });

export function useClosing(month: string) {
  const today = useToday();
  const accounts = useQuery(accountsQuery);
  const query = closingQuery(month);
  const closing = useQuery(query);
  const isChanging = useIsChanging();
  const queryClient = useQueryClient();
  const { error, ...retry } = combineQueries([accounts, closing]);

  let view: ClosingView | undefined;
  if (accounts.data && closing.data) {
    const { money, cards } = visibleAccounts(accounts.data);
    const checked = new Map(closing.data.accounts.map((one) => [one.accountId, one]));
    view = {
      month,
      closing: closing.data,
      // Lo que se cuadró al cerrar cuenta aunque después se haya archivado.
      rows: (closing.data.closedAt === null ? [...money, ...cards] : accounts.data).flatMap(
        (account) => {
          const row = checked.get(account.id);
          return row ? [{ ...row, account }] : [];
        },
      ),
      today,
      isConfirmed: !isChanging && !queryClient.getQueryState(query.queryKey)?.isInvalidated,
      refresh: {
        error: closing.error,
        isRetrying: closing.isFetching,
        onRetry: () => void closing.refetch(),
      },
    };
  }
  return { view, error, retry };
}
