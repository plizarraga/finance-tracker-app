import { createPasskeySchema, passkeySignInSchema } from "contract";
import { Hono } from "hono";
import type { AppEnv } from "../../core/config/env.ts";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findPasskeys } from "./passkeys.repository.ts";
import {
  createPasskey,
  creationOptions,
  removePasskey,
  signInOptions,
  signInWithPasskey,
} from "./passkeys.service.ts";

/** Para entrar: responden sin sesión. Pedir las opciones es un `POST` porque guarda el reto que se va a firmar. */
export const passkeySignInRoutes = new Hono<AppEnv>()
  .post("/options", (c) => signInOptions(c.env, c.req.raw))
  .post("/", validate("json", passkeySignInSchema), (c) =>
    signInWithPasskey(c.env, c.req.raw, c.req.valid("json")),
  );

export const passkeysRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ passkeys: await findPasskeys(c.env.DB, c.var.user.id) }))
  .post("/options", (c) => creationOptions(c.env, c.req.raw))
  .post("/", validate("json", createPasskeySchema), (c) =>
    createPasskey(c.env, c.req.raw, c.req.valid("json")),
  )
  .delete("/:id", validateId, async (c) => {
    await removePasskey(c.env.DB, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });
