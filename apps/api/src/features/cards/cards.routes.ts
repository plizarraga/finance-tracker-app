import {
  captureStatementSchema,
  cardQuerySchema,
  idSchema,
  localDateSchema,
  movePurchasesSchema,
  setCreditLimitSchema,
} from "contract";
import { Hono } from "hono";
import { z } from "zod";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import {
  captureStatement,
  getCard,
  moveCardPurchases,
  removeCreditLimit,
  setCreditLimit,
} from "./cards.service.ts";

const validateIdAndDate = validate("param", z.object({ id: idSchema, date: localDateSchema }), 404);

export const cardsRoutes = new Hono<SessionEnv>()
  .get("/:id", validateId, validate("query", cardQuerySchema), async (c) =>
    c.json(
      await getCard(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("query").today),
    ),
  )
  .put(
    "/:id/limits/:date",
    validateIdAndDate,
    validate("json", setCreditLimitSchema),
    async (c) => {
      const { id, date } = c.req.valid("param");
      const limit = { fromDate: date, cents: c.req.valid("json").cents };
      return c.json({ limits: await setCreditLimit(c.env.DB, c.var.user.id, id, limit) });
    },
  )
  .delete("/:id/limits/:date", validateIdAndDate, async (c) => {
    const { id, date } = c.req.valid("param");
    return c.json({ limits: await removeCreditLimit(c.env.DB, c.var.user.id, id, date) });
  })
  .put(
    "/:id/statements/:date",
    validateIdAndDate,
    validate("json", captureStatementSchema),
    async (c) => {
      const { id, date } = c.req.valid("param");
      return c.json(await captureStatement(c.env.DB, c.var.user.id, id, date, c.req.valid("json")));
    },
  )
  .post(
    "/:id/statements/:date/purchases",
    validateIdAndDate,
    validate("json", movePurchasesSchema),
    async (c) => {
      const { id, date } = c.req.valid("param");
      return c.json(
        await moveCardPurchases(c.env.DB, c.var.user.id, id, date, c.req.valid("json")),
      );
    },
  );
