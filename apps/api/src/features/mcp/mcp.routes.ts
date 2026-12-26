import { type AuthInfo, createMcpHandler } from "@modelcontextprotocol/server";
import { type Context, Hono } from "hono";
import { readVapid } from "../../core/web-push/vapid.ts";
import {
  type AssistantEnv,
  requireAssistant,
} from "../assistants/middleware/require-assistant.middleware.ts";
import { notifyAssistantChange } from "../notifications/assistant-notices.service.ts";
import { buildServer, type Caller } from "./server.ts";

/*
 * Un servidor por petición y sin sesión: el permiso se lee cada vez y no hace falta recordar nada entre dos
 * llamadas. Las herramientas reciben a quien llama, no su token, así que otra forma de autenticarse no las toca.
 */
const handler = createMcpHandler(({ authInfo }) =>
  buildServer(authInfo?.extra as unknown as Caller),
);

const toAuthInfo = (caller: Caller): AuthInfo => ({
  // Obligatorio en la biblioteca, pero nadie lo necesita: así no puede acabar en un registro.
  token: "",
  clientId: caller.assistant.id,
  scopes: [],
  extra: caller,
});

/** El aviso sale después de responder: el asistente no espera al servicio push. */
function callerOf(c: Context<AssistantEnv>): Caller {
  const { DB: db, MCP_RATE_LIMIT: callLimit } = c.env;
  const { assistant } = c.var;
  const vapid = readVapid(c.env);
  return {
    db,
    assistant,
    callLimit,
    notify: (action) => {
      if (vapid) c.executionCtx.waitUntil(notifyAssistantChange(db, vapid, assistant, action));
    },
  };
}

export const mcpRoutes = new Hono<AssistantEnv>()
  .use(requireAssistant)
  .all("/", (c) => handler.fetch(c.req.raw, { authInfo: toAuthInfo(callerOf(c)) }));
