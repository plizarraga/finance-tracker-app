import { checkAccountSchema, closeMonthSchema, idSchema, monthSchema } from "contract";
import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findClosing, findClosings } from "./closings.repository.ts";
import { checkAccount, closeClosing, reopenClosing } from "./closings.service.ts";

const params = z.object({ month: monthSchema });
const validateMonth = validate("param", params, 404);

export const closingsRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ closings: await findClosings(c.env.DB, c.var.user.id) }))
  .get("/:month", validateMonth, async (c) =>
    c.json(await findClosing(c.env.DB, c.var.user.id, c.req.valid("param").month)),
  )
  .put(
    "/:month/accounts/:id",
    validate("param", params.extend({ id: idSchema }), 404),
    validate("json", checkAccountSchema),
    async (c) => {
      const { month, id } = c.req.valid("param");
      return c.json(await checkAccount(c.env.DB, c.var.user.id, month, id, c.req.valid("json")));
    },
  )
  .post("/:month/close", validateMonth, validate("json", closeMonthSchema), async (c) => {
    const { month } = c.req.valid("param");
    return c.json(await closeClosing(c.env.DB, c.var.user.id, month, c.req.valid("json").today));
  })
  .post("/:month/reopen", validateMonth, async (c) =>
    c.json(await reopenClosing(c.env.DB, c.var.user.id, c.req.valid("param").month)),
  );
