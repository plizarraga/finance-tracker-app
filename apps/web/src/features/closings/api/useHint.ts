import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNames } from "@/features/movements/api/useNames";
import { combineQueries } from "@/shared/utils/combine-queries";
import { nextHint } from "../utils/hint-question.ts";
import { hintsQuery } from "./closing-writes.ts";
import { type ClosingRow, type ClosingView, checkKey } from "./useClosing.ts";
import { useClosingNotes } from "./useClosingNotes.ts";

/** La pista que toca ofrecer de una cuenta que no cuadra. */
export function useHint(view: ClosingView, row: ClosingRow) {
  const { month, isConfirmed } = view;
  const { account } = row;
  const queryClient = useQueryClient();
  const { discarded } = useClosingNotes(month, account.id);
  const { names, queries } = useNames();
  const hints = useQuery({
    ...hintsQuery(queryClient, checkKey(view, row), row),
    enabled: isConfirmed,
  });
  const isSearching = hints.isFetching || (!names && !combineQueries(queries).error);
  const offered =
    isConfirmed && !isSearching ? nextHint(hints.data ?? [], discarded, account) : undefined;
  return { hints, isSearching, offered };
}
