import { type AuthInfo, createMcpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import {
  type AssistantEnv,
  requireAssistant,
} from "../assistants/middleware/require-assistant.middleware.ts";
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

export const mcpRoutes = new Hono<AssistantEnv>().use(requireAssistant).all("/", (c) =>
  handler.fetch(c.req.raw, {
    authInfo: toAuthInfo({ db: c.env.DB, assistant: c.var.assistant }),
  }),
);
