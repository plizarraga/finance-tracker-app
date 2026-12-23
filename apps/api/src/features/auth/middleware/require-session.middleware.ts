import type { SessionUser } from "contract";
import { createMiddleware } from "hono/factory";
import type { Env } from "../../../core/config/env.ts";
import { errorBody } from "../../../core/errors/api-error.ts";
import { createAuth } from "../auth.ts";

export type SessionEnv = {
  Bindings: Env;
  Variables: { user: SessionUser & { id: string }; sessionId: string };
};

/** Exige una sesión vigente y deja a la persona en `c.var.user` y cuál es su sesión en `c.var.sessionId`. */
export const requireSession = createMiddleware<SessionEnv>(async (c, next) => {
  const auth = createAuth(c.env, new URL(c.req.url).origin);
  const { response, headers } = await auth.api.getSession({
    headers: c.req.raw.headers,
    returnHeaders: true,
  });
  if (!response) return c.json(errorBody(401), 401);

  const { id, name, email } = response.user;
  c.set("user", { id, name, email });
  c.set("sessionId", response.session.id);
  await next();

  // Al renovarse la sesión, la cookie nueva tiene que llegar al navegador o vencería la anterior. Si la
  // ruta puso la suya (cerrar sesión, cambiar contraseña), esa manda.
  if (c.res.headers.has("set-cookie")) return;
  for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
});
