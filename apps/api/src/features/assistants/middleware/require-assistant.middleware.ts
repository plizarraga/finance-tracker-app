import { createMiddleware } from "hono/factory";
import type { Env } from "../../../core/config/env.ts";
import { errorBody } from "../../../core/errors/api-error.ts";
import { hashToken, isToken } from "../assistant-token.ts";
import { type AssistantIdentity, identifyAssistant } from "../assistants.repository.ts";

export type AssistantEnv = { Bindings: Env; Variables: { assistant: AssistantIdentity } };

const REALM = 'Bearer realm="mcp"';
/** El mismo para todos los casos: no dice cuál es, ni si ese token existió. */
const NOT_VALID = {
  message:
    "El token no sirve: no es válido, caducó, se cambió o el asistente está desconectado. Revísalo en la app.",
};

/** Exige el token de un asistente vigente y lo deja en `c.var.assistant`. */
export const requireAssistant = createMiddleware<AssistantEnv>(async (c, next) => {
  const [, token] = /^Bearer +(\S+)$/i.exec(c.req.header("authorization") ?? "") ?? [];
  const assistant =
    token && isToken(token) ? await identifyAssistant(c.env.DB, await hashToken(token)) : undefined;
  if (!assistant) {
    c.header("www-authenticate", token ? `${REALM}, error="invalid_token"` : REALM);
    return c.json(errorBody(401, NOT_VALID), 401);
  }
  c.set("assistant", assistant);
  await next();
});
