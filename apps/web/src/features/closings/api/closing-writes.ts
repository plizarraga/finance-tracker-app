import { type QueryClient, queryOptions } from "@tanstack/react-query";
import {
  type AccountCheck,
  type AccountCheckResult,
  addDays,
  type Closing,
  type ClosingAccount,
} from "contract";
import { ApiError, api, send } from "@/core/http/client";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { accountMovementsQuery } from "@/features/movements/api/movements.queries";
import { closingListQuery, closingQuery } from "./closings.queries.ts";

/** Qué cuenta de qué mes, y qué día es hoy para quien responde. */
export type CheckKey = { month: string; accountId: string; today: string };
type Answer = Pick<AccountCheck, "answeredCents" | "pendingIds">;

const putCheck = async (
  { month, accountId, today }: CheckKey,
  answer: Answer,
): Promise<AccountCheckResult> => {
  const param = { month, id: accountId };
  const request = api.closings[":month"].accounts[":id"].$put({
    param,
    json: { today, ...answer },
  });
  return (await send(request)).json();
};

/** Compara la respuesta. Un pendiente que ya se borró o se cambió de cuenta se quita y se vuelve a comparar. */
async function compare(
  queryClient: QueryClient,
  key: CheckKey,
  answer: Answer,
): Promise<AccountCheckResult> {
  try {
    return await putCheck(key, answer);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "pending_not_in_account") throw error;
    const from = addDays(`${key.month}-01`, -31);
    const movements = await queryClient.fetchQuery({
      ...accountMovementsQuery(key.accountId, from),
      staleTime: 0,
    });
    const known = new Set(movements.map(({ id }) => id));
    return putCheck(key, {
      ...answer,
      pendingIds: answer.pendingIds.filter((id) => known.has(id)),
    });
  }
}

const HINTS_KEY = ["closings", "hints"];

/**
 * Qué puede explicar la diferencia. La API solo lo dice al comparar, así que pedirlo repite la misma respuesta:
 * no la cambia. Por eso, tras corregir un movimiento, la cuenta se revisa sola sin preguntar otra vez el monto.
 */
export const hintsQuery = (queryClient: QueryClient, key: CheckKey, row: ClosingAccount) => {
  const { answeredCents, pendingIds, differenceCents } = row;
  return queryOptions({
    queryKey: [...HINTS_KEY, key, { answeredCents, pendingIds, differenceCents }],
    queryFn: async () => {
      const answer = { answeredCents: answeredCents ?? 0, pendingIds };
      const { account, hints } = await compare(queryClient, key, answer);
      // Algo cambió desde otro lado: el mes que se ve ya no es el que se comparó.
      if (account.differenceCents !== differenceCents) refreshMonth(queryClient);
      return hints;
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
};

const refreshMonth = (queryClient: QueryClient) =>
  void queryClient.invalidateQueries({ queryKey: ["closings", "month"] });

/** Lo que cambia una respuesta: no mueve dinero, solo el cierre y cuándo se cuadró cada cuenta. */
const CHECK_KEYS = [closingListQuery.queryKey, ["closings", "month"], ["accounts"]];

/** Guarda cuánto hay hoy, o qué falta por aparecer en el banco, y deja la cuenta como quedó. */
export const checkAccount = (queryClient: QueryClient, key: CheckKey, answer: Answer) =>
  thenRefresh(
    queryClient,
    (async () => {
      // Una pista en camino lleva la respuesta de antes: si llegara después, la dejaría en lugar de esta.
      const pending = queryClient.getQueryCache().findAll({ queryKey: HINTS_KEY });
      await Promise.allSettled(pending.flatMap((query) => query.promise ?? []));
      const { account, hints } = await compare(queryClient, key, answer);
      queryClient.setQueryData(hintsQuery(queryClient, key, account).queryKey, hints);
      queryClient.setQueryData(
        closingQuery(key.month).queryKey,
        (closing) =>
          closing && {
            ...closing,
            accounts: closing.accounts.map((one) =>
              one.accountId === key.accountId ? account : one,
            ),
          },
      );
    })(),
    CHECK_KEYS,
  );

const changeMonth = (queryClient: QueryClient, request: Promise<{ json(): Promise<Closing> }>) =>
  thenRefresh(
    queryClient,
    (async () => {
      const closing = await (await request).json();
      queryClient.setQueryData(closingQuery(closing.month).queryKey, closing);
    })(),
  );

export const closeMonth = (queryClient: QueryClient, month: string, today: string) =>
  changeMonth(
    queryClient,
    send(api.closings[":month"].close.$post({ param: { month }, json: { today } })),
  );

export const reopenMonth = (queryClient: QueryClient, month: string) =>
  changeMonth(queryClient, send(api.closings[":month"].reopen.$post({ param: { month } })));

/** Un movimiento que todavía no aparece en el banco no cuenta en la comparación; al aparecer, vuelve a contar. */
export const setPending = (
  queryClient: QueryClient,
  key: CheckKey,
  movementId: string,
  isPending: boolean,
) => {
  // Se lee al mandarlo: entre tocar y deshacer pudo cambiar la respuesta.
  const row = queryClient
    .getQueryData(closingQuery(key.month).queryKey)
    ?.accounts.find(({ accountId }) => accountId === key.accountId);
  const others = (row?.pendingIds ?? []).filter((id) => id !== movementId);
  return checkAccount(queryClient, key, {
    answeredCents: row?.answeredCents ?? 0,
    pendingIds: isPending ? [...others, movementId] : others,
  });
};
