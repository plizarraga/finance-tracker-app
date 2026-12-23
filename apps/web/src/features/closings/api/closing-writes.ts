import { type QueryClient, queryOptions } from "@tanstack/react-query";
import {
  type AccountCheck,
  type AccountCheckResult,
  type Closing,
  type ClosingAccount,
} from "contract";
import { ApiError, api, send } from "@/core/http/client";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { mustAnswer } from "../utils/progress.ts";
import { closingListQuery, closingQuery } from "./closings.queries.ts";
import { pendingMovementsQuery } from "./pending-movements.ts";
import { notePendings } from "./useClosingNotes.ts";

/** Qué cuenta de qué mes, y qué día es hoy para quien responde. */
export type CheckKey = { month: string; accountId: string; openingDate: string; today: string };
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
    const movements = await queryClient.fetchQuery({
      ...pendingMovementsQuery(key, answer.pendingIds),
      staleTime: 0,
    });
    const known = new Set(movements.map(({ id }) => id));
    return putCheck(key, {
      ...answer,
      pendingIds: answer.pendingIds.filter((id) => known.has(id)),
    });
  }
}

/** Lo que se pide repitiendo la respuesta guardada. */
const REPEATS_KEY = ["closings", "repeats"];

/** Una repetición en camino lleva la respuesta de antes: si llegara después, la dejaría en lugar de la nueva. */
async function settleRepeats(queryClient: QueryClient) {
  const inFlight = queryClient.getQueryCache().findAll({ queryKey: REPEATS_KEY });
  await Promise.allSettled(inFlight.flatMap((query) => query.promise ?? []));
}

/** Repite la respuesta de una cuenta. Si ya no es la que se ve, el mes se vuelve a leer. */
async function repeatAnswer(queryClient: QueryClient, key: CheckKey, row: ClosingAccount) {
  const { answeredCents, pendingIds, differenceCents } = row;
  const answer = { answeredCents: answeredCents ?? 0, pendingIds };
  const result = await compare(queryClient, key, answer);
  const isSame =
    result.account.differenceCents === differenceCents &&
    result.account.pendingIds.length === pendingIds.length;
  if (!isSame) void queryClient.invalidateQueries({ queryKey: ["closings", "month"] });
  return { ...result, isSame };
}

/**
 * Qué puede explicar la diferencia. La API solo lo dice al comparar, así que pedirlo repite la misma respuesta:
 * no la cambia. Por eso, tras corregir un movimiento, la cuenta se revisa sola sin preguntar otra vez el monto.
 */
export const hintsQuery = (queryClient: QueryClient, key: CheckKey, row: ClosingAccount) => {
  const { answeredCents, pendingIds, differenceCents } = row;
  return queryOptions({
    queryKey: [...REPEATS_KEY, "hints", key, { answeredCents, pendingIds, differenceCents }],
    queryFn: async () => (await repeatAnswer(queryClient, key, row)).hints,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
};

/** Deja registrado que la cuenta cuadró. Si falla no se dice: cerrar vuelve a comparar todo de todas formas. */
export const recordQuery = (queryClient: QueryClient, key: CheckKey, row: ClosingAccount) =>
  queryOptions({
    queryKey: [...REPEATS_KEY, "record", key],
    queryFn: async () => {
      const { account, isSame } = await repeatAnswer(queryClient, key, row);
      const { queryKey } = closingQuery(key.month);
      // Si el mes se está volviendo a leer, esa lectura es más nueva.
      if (isSame && !queryClient.getQueryState(queryKey)?.isInvalidated) {
        showAccount(queryClient, key.month, account);
      }
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      return account;
    },
  });

/** Deja una cuenta como quedó en el mes ya cargado. */
const showAccount = (queryClient: QueryClient, month: string, account: ClosingAccount) =>
  queryClient.setQueryData(
    closingQuery(month).queryKey,
    (closing) =>
      closing && {
        ...closing,
        accounts: closing.accounts.map((one) =>
          one.accountId === account.accountId ? account : one,
        ),
      },
  );

/** Lo que cambia una respuesta: no mueve dinero, solo el cierre y cuándo se cuadró cada cuenta. */
const CHECK_KEYS = [closingListQuery.queryKey, ["closings", "month"], ["accounts"]];

/** Guarda cuánto hay hoy, o qué falta por aparecer en el banco, y deja la cuenta como quedó. */
export const checkAccount = (queryClient: QueryClient, key: CheckKey, answer: Answer) =>
  thenRefresh(
    queryClient,
    (async () => {
      await settleRepeats(queryClient);
      const { account, hints } = await compare(queryClient, key, answer);
      queryClient.setQueryData(hintsQuery(queryClient, key, account).queryKey, hints);
      showAccount(queryClient, key.month, account);
      notePendings(queryClient, key, () => undefined);
    })(),
    CHECK_KEYS,
  );

const changeMonth = (
  queryClient: QueryClient,
  request: () => Promise<{ json(): Promise<Closing> }>,
) =>
  thenRefresh(
    queryClient,
    (async () => {
      await settleRepeats(queryClient);
      const closing = await (await request()).json();
      queryClient.setQueryData(closingQuery(closing.month).queryKey, closing);
    })(),
  );

export const closeMonth = (queryClient: QueryClient, month: string, today: string) =>
  changeMonth(queryClient, () =>
    send(api.closings[":month"].close.$post({ param: { month }, json: { today } })),
  );

export const reopenMonth = (queryClient: QueryClient, month: string) =>
  changeMonth(queryClient, () => send(api.closings[":month"].reopen.$post({ param: { month } })));

/**
 * Un movimiento que todavía no aparece en el banco no cuenta en la comparación; al aparecer, vuelve a contar.
 * Si falta decir cuánto hay hoy solo se anota: mandarlo repetiría un monto que ya no vale, o uno que nadie dio.
 */
export const setPending = async (
  queryClient: QueryClient,
  key: CheckKey,
  movementId: string,
  isPending: boolean,
) => {
  // Se lee al mandarlo: entre tocar y deshacer pudo cambiar la respuesta.
  const row = queryClient
    .getQueryData(closingQuery(key.month).queryKey)
    ?.accounts.find(({ accountId }) => accountId === key.accountId);
  if (!row) throw new Error("El cierre ya no está cargado.");
  const change = (pendingIds: string[]) => {
    const others = pendingIds.filter((id) => id !== movementId);
    return isPending ? [...others, movementId] : others;
  };
  if (row.answeredCents === null || mustAnswer(row, key.today)) {
    return notePendings(queryClient, key, (noted) => change(noted ?? row.pendingIds));
  }
  await checkAccount(queryClient, key, {
    answeredCents: row.answeredCents,
    pendingIds: change(row.pendingIds),
  });
};
