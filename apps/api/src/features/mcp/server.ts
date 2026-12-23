import type { D1Database } from "@cloudflare/workers-types";
import { McpServer } from "@modelcontextprotocol/server";
import { localDateIn } from "contract";
import type { AssistantIdentity } from "../assistants/assistants.repository.ts";
import { consultTools } from "./consult-tools.ts";
import { INSTRUCTIONS } from "./instructions.ts";
import { recordTools } from "./record-tools.ts";

export type Caller = { db: D1Database; assistant: AssistantIdentity };

export function buildServer({ db, assistant }: Caller): McpServer {
  const server = new McpServer(
    { name: "finance-tracker", title: "Finance Tracker", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  const context = { db, assistant, today: localDateIn(new Date(), assistant.timeZone) };
  // Sin permiso, las de registrar no existen para él: ni en la lista ni al llamarlas.
  const tools = assistant.canRecord ? [...consultTools, ...recordTools] : consultTools;
  for (const tool of tools) tool.register(server, context);
  return server;
}
