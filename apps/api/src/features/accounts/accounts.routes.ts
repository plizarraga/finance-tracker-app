import { accountListQuerySchema, createAccountSchema, updateAccountSchema } from "contract";
import { Hono } from "hono";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import {
  createAccount,
  editAccount,
  listAccounts,
  setAccountArchived,
} from "./accounts.service.ts";

export const accountsRoutes = new Hono<SessionEnv>()
  .get("/", validate("query", accountListQuerySchema), async (c) =>
    c.json({
      accounts: await listAccounts(c.env.DB, c.var.user.id, c.req.valid("query").today),
    }),
  )
  .post("/", validate("json", createAccountSchema), async (c) => {
    const { created, account } = await createAccount(c.env.DB, c.var.user.id, c.req.valid("json"));
    return c.json(account, created ? 201 : 200);
  })
  .patch("/:id", validateId, validate("json", updateAccountSchema), async (c) =>
    c.json(
      await editAccount(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .post("/:id/archive", validateId, async (c) =>
    c.json(await setAccountArchived(c.env.DB, c.var.user.id, c.req.valid("param").id, true)),
  )
  .post("/:id/restore", validateId, async (c) =>
    c.json(await setAccountArchived(c.env.DB, c.var.user.id, c.req.valid("param").id, false)),
  );
