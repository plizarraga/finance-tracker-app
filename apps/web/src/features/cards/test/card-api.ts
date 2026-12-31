import { waitFor } from "@testing-library/react";
import {
  type Card,
  type CardOverview,
  type CardStatement,
  captureStatementSchema,
  createMovementSchema,
  type Movement,
  movePurchasesSchema,
  setCreditLimitSchema,
  statementDueDate,
  type Template,
} from "contract";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildCard } from "./card.factory.ts";
import { BALANCED, CARD, CASH, CHECKING, OTHER_CARD, TODAY, TOMORROW } from "./december-card.ts";

type WriteRoute = "capture" | "move" | "limit" | "movement" | "delete";
export type CardApiOptions = {
  card?: Card;
  /** Las transferencias de la tarjeta, de donde sale la cuenta que se propone al pagar. */
  transfers?: Movement[];
  /** Las plantillas. Se llama en cada petición: puede tardar, o fallar con `fail()`. */
  templates?: () => Template[] | Response | Promise<Template[]>;
  /** Cómo queda el corte al capturarlo o al mover una compra. */
  statementAfter?: CardStatement;
  /** Hay otra tarjeta, Verde, con los mismos datos. */
  hasOtherCard?: boolean;
};

/** Lo que la lista de cuentas dice de esa tarjeta, como lo manda la API. */
const overviewOf = ({ limitCents, currentStatement, nextStatement }: Card): CardOverview => ({
  limitCents,
  statement: currentStatement && {
    remainingCents: currentStatement.remainingCents,
    dueDate: statementDueDate(currentStatement),
  },
  nextStatementDate: nextStatement?.date ?? null,
});

/** La tarjeta Azul de mentira: guarda lo que se le manda, y se puede caer, tardar o rechazar algo. */
export function cardApi(options: CardApiOptions = {}) {
  let { card = buildCard(), statementAfter = BALANCED } = options;
  const { transfers = [], templates = () => [], hasOtherCard = false } = options;
  let isDown = false;
  let cardAnswers = 0;
  let failure: (() => Response) | undefined;
  const sent: { route: WriteRoute; body: unknown }[] = [];
  const held: Partial<Record<"card" | "movement", Promise<void>>> = {};

  function write(route: WriteRoute, body: unknown, respond: () => unknown) {
    sent.push({ route, body });
    const failed = failure;
    failure = undefined;
    return failed ? failed() : respond();
  }
  const saveStatement = () => {
    card = { ...card, currentStatement: statementAfter };
    return statementAfter;
  };

  const saveLimit = (_: unknown, body: unknown) =>
    write("limit", setCreditLimitSchema.parse(body), () => ({ limits: [] }));

  const requests = stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({
          id: CARD,
          name: "Azul",
          kind: "credit",
          statementDay: card.statementDay,
          card: overviewOf(card),
        }),
        ...(hasOtherCard ? [buildAccount({ id: OTHER_CARD, name: "Verde", kind: "credit" })] : []),
        buildAccount({ id: CHECKING, name: "Nómina" }),
        buildAccount({ id: CASH, name: "Efectivo" }),
      ],
      categories: () => [buildCategory({ id: testId(201), name: "Comida" })],
    }),
    "/movements": ({ type }) => ({
      movements: type === "transfer" ? transfers : [],
      nextCursor: null,
    }),
    "/templates": async () => {
      const answer = await templates();
      return answer instanceof Response ? answer : { templates: answer };
    },
    "/movements/totals": () => ({ totals: [] }),
    "/cards/:id": async (_, __, id) => {
      await held.card;
      cardAnswers += 1;
      return isDown ? fail() : { ...card, accountId: id };
    },
    "PUT /cards/:id/statements/2026-12-12": (_, body) =>
      write("capture", captureStatementSchema.parse(body), saveStatement),
    "POST /cards/:id/statements/2026-12-12/purchases": (_, body) =>
      write("move", movePurchasesSchema.parse(body), saveStatement),
    [`PUT /cards/:id/limits/${TODAY}`]: saveLimit,
    [`PUT /cards/:id/limits/${TOMORROW}`]: saveLimit,
    "POST /movements": async (_, body) => {
      await held.movement;
      return write("movement", createMovementSchema.parse(body), () => ({ movement: body }));
    },
    "DELETE /movements/:id": (_, __, id) => write("delete", id, () => undefined),
  });

  return {
    requests,
    /** Lo que se mandó a esa ruta, en orden. */
    bodies: (route: WriteRoute) =>
      sent.filter((one) => one.route === route).map(({ body }) => body),
    /** Todo lo que se mandó, a cualquier ruta. */
    sent,
    /** Lo siguiente que se guarde responde eso, en vez de lo suyo: `fail()` u `offline`. */
    failNext: (respond: () => Response) => {
      failure = respond;
    },
    /** Desde aquí leer la tarjeta falla. */
    goDown: () => {
      isDown = true;
    },
    /** Leer la tarjeta vuelve a funcionar y responde esa. */
    comeBack: (next = card) => {
      isDown = false;
      card = next;
    },
    /** Cómo queda el corte la próxima vez que se guarde algo. */
    saveNextAs: (statement: CardStatement) => {
      statementAfter = statement;
    },
    /** Esa ruta no responde hasta que se llame lo que devuelve. */
    hold: (route: keyof typeof held) => {
      let release = () => {};
      held[route] = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => release();
    },
    /** Espera a que la tarjeta se haya leído esas veces. */
    cardReads: (times: number) =>
      waitFor(() => {
        if (cardAnswers < times) throw new Error(`La tarjeta se ha leído ${cardAnswers} veces`);
      }),
  };
}
