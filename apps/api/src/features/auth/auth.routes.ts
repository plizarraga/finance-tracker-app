import { changePasswordSchema, signInSchema } from "contract";
import { Hono } from "hono";
import type { AppEnv } from "../../core/config/env.ts";
import { validate } from "../../core/middleware/validate.middleware.ts";
import { changePassword, signIn, signOut } from "./auth.service.ts";
import type { SessionEnv } from "./middleware/require-session.middleware.ts";

/** Con las de entrar con passkey, lo único de `/api/v1` que responde sin sesión. */
export const signInRoutes = new Hono<AppEnv>().post(
  "/auth/sign-in/email",
  validate("json", signInSchema),
  (c) => signIn(c.env, c.req.raw, c.req.valid("json")),
);

export const authRoutes = new Hono<SessionEnv>()
  .get("/session", (c) => {
    const { name, email } = c.var.user;
    return c.json({ user: { name, email } });
  })
  .post("/auth/sign-out", (c) => signOut(c.env, c.req.raw))
  .post("/auth/change-password", validate("json", changePasswordSchema), (c) =>
    changePassword(c.env, c.req.raw, c.req.valid("json")),
  );
