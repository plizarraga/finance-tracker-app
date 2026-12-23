import { createAccountSchema, updateAccountSchema } from "contract";
import { Hono } from "hono";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findAccounts } from "./accounts.repository.ts";
import { setAccountArchived, createAccount, editAccount } from "./accounts.service.ts";

export const accountsRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ accounts: await findAccounts(c.env.DB, c.var.user.id) }))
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
