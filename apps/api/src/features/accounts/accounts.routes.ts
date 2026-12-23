import { createAccountSchema, updateAccountSchema } from "contract";
import { Hono } from "hono";
import { validateJson } from "../../core/middleware/validate-json.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findAccounts } from "./accounts.repository.ts";
import { setAccountArchived, createAccount, editAccount } from "./accounts.service.ts";

export const accountsRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ accounts: await findAccounts(c.env.DB, c.var.user.id) }))
  .post("/", validateJson(createAccountSchema), async (c) => {
    const { created, account } = await createAccount(c.env.DB, c.var.user.id, c.req.valid("json"));
    return c.json(account, created ? 201 : 200);
  })
  .patch("/:id", validateJson(updateAccountSchema), async (c) =>
    c.json(await editAccount(c.env.DB, c.var.user.id, c.req.param("id"), c.req.valid("json"))),
  )
  .post("/:id/archive", async (c) =>
    c.json(await setAccountArchived(c.env.DB, c.var.user.id, c.req.param("id"), true)),
  )
  .post("/:id/restore", async (c) =>
    c.json(await setAccountArchived(c.env.DB, c.var.user.id, c.req.param("id"), false)),
  );
