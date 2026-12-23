import { useQuery } from "@tanstack/react-query";
import type { Account, Card, CardStatement } from "contract";
import { useParams } from "react-router";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { closingsQuery } from "@/features/closings/api/closings.queries";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { isStatementClosed } from "../statement-status.ts";
import { cardQuery } from "./cards.queries.ts";

export type CardView = {
  account: Account;
  accounts: Account[];
  card: Card;
  statement: CardStatement | null;
  /** El corte es de un mes cerrado: se ve, pero no se cambia. */
  isClosed: boolean;
  today: string;
};

/** La tarjeta de la dirección, con lo que hace falta para cualquiera de sus pantallas. */
export function useCard() {
  const { id = "" } = useParams();
  const today = useToday();
  const accounts = useQuery(accountsQuery);
  const card = useQuery(cardQuery(id, today));
  const closings = useQuery(closingsQuery);
  const account = accounts.data?.find((one) => one.id === id && one.kind === "credit");
  const { error, ...retry } = combineQueries([accounts, card, closings]);

  let view: CardView | undefined;
  if (account && accounts.data && card.data && closings.data) {
    const statement = card.data.currentStatement;
    view = {
      account,
      accounts: accounts.data,
      card: card.data,
      statement,
      isClosed: statement !== null && isStatementClosed(statement.date, closings.data),
      today,
    };
  }
  return { id, account, view, isMissing: accounts.data !== undefined && !account, error, retry };
}
