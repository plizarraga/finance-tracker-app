import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Account, Card, CardStatement } from "contract";
import { useParams } from "react-router";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { useIsChanging } from "@/features/movements/api/movement-writes";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { cardQuery } from "./cards.queries.ts";

export type CardView = {
  account: Account;
  accounts: Account[];
  card: Card;
  statement: CardStatement | null;
  /** Ya es la de hoy y cuenta el último cambio. Mientras no, no se propone un monto: el mismo pago se registraría dos veces. */
  isConfirmed: boolean;
  /** Por qué no se pudo volver a leer, con cómo reintentar. */
  refresh: { error: unknown; isRetrying: boolean; onRetry: () => void };
  today: string;
};

/** La tarjeta de la dirección, con lo que hace falta para cualquiera de sus pantallas. */
export function useCard() {
  const { id = "" } = useParams();
  const today = useToday();
  const accounts = useQuery(accountsQuery);
  const query = cardQuery(id, today);
  const card = useQuery(query);
  // Al cambiar el día se pide otra vez: hasta que llegue, o si falla, se queda la de ayer y lo que se teclea.
  // `placeholderData` no sirve: si la petición falla, deja de darla.
  const shown = useFrozen(card.data, card.data === undefined);
  const isChanging = useIsChanging();
  const queryClient = useQueryClient();
  const account = accounts.data?.find((one) => one.id === id && one.kind === "credit");
  const { error, ...retry } = combineQueries([accounts, card]);

  let view: CardView | undefined;
  if (account && accounts.data && shown?.accountId === id) {
    view = {
      account,
      accounts: accounts.data,
      card: shown,
      statement: shown.currentStatement,
      isConfirmed:
        card.data !== undefined &&
        !isChanging &&
        !queryClient.getQueryState(query.queryKey)?.isInvalidated,
      refresh: {
        error: card.error,
        isRetrying: card.isFetching,
        onRetry: () => void card.refetch(),
      },
      today,
    };
  }
  return { id, account, view, isMissing: accounts.data !== undefined && !account, error, retry };
}
