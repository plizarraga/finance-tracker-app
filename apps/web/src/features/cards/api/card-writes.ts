import type { QueryClient } from "@tanstack/react-query";
import type { CardStatement, PurchaseMove, StatementCapture } from "contract";
import { api, send } from "@/core/http/client";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { cardQuery } from "./cards.queries.ts";

/** De qué tarjeta y qué día es hoy: con eso se piden sus datos. */
export type CardKey = { id: string; today: string };

/** Guarda y deja el corte como quedó, para que la tarjeta no enseñe un momento lo de antes. */
const changeStatement = (
  queryClient: QueryClient,
  { id, today }: CardKey,
  request: Promise<{ json: () => Promise<CardStatement> }>,
): Promise<CardStatement> =>
  thenRefresh(
    queryClient,
    (async () => {
      const statement = await (await request).json();
      queryClient.setQueryData(
        cardQuery(id, today).queryKey,
        // Si el día cambió con la pantalla abierta, el que se guardó puede ya no ser el vigente.
        (card) =>
          card?.currentStatement?.date === statement.date
            ? { ...card, currentStatement: statement }
            : card,
      );
      return statement;
    })(),
  );

export const captureStatement = (
  queryClient: QueryClient,
  card: CardKey,
  date: string,
  captured: Omit<StatementCapture, "today">,
) =>
  changeStatement(
    queryClient,
    card,
    send(
      api.cards[":id"].statements[":date"].$put({
        param: { id: card.id, date },
        json: { today: card.today, ...captured },
      }),
    ),
  );

export const movePurchases = (
  queryClient: QueryClient,
  card: CardKey,
  date: string,
  move: PurchaseMove,
) =>
  changeStatement(
    queryClient,
    card,
    send(
      api.cards[":id"].statements[":date"].purchases.$post({
        param: { id: card.id, date },
        json: move,
      }),
    ),
  );

/** El límite nuevo aplica desde hoy: lo de antes conserva el suyo. */
export const setLimit = (queryClient: QueryClient, { id, today }: CardKey, cents: number) =>
  thenRefresh(
    queryClient,
    send(api.cards[":id"].limits[":date"].$put({ param: { id, date: today }, json: { cents } })),
  );
