import { McpServer } from "@modelcontextprotocol/server";
import { localDateIn } from "contract";
import type { RateLimit } from "@cloudflare/workers-types";
import { limitToolCalls } from "./call-limit.ts";
import { logToolCalls } from "./call-log.ts";
import { consultTools } from "./consult-tools.ts";
import { INSTRUCTIONS } from "./instructions.ts";
import { recordingNotAllowed } from "./mcp-errors.ts";
import { recordTools } from "./record-tools.ts";
import { failure, type ToolContext } from "./tool.ts";

export type Caller = Omit<ToolContext, "today"> & { callLimit: RateLimit };

export function buildServer({ callLimit, ...caller }: Caller): McpServer {
  const { assistant } = caller;
  const server = new McpServer(
    { name: "finance-tracker", title: "Finanzas", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  const context = { ...caller, today: localDateIn(new Date(), assistant.timeZone) };
  const allTools = [...consultTools, ...recordTools];
  const tools = assistant.canRecord ? allTools : consultTools;
  // Las de registrar cuentan aunque falte el permiso: existen, solo que este asistente no puede usarlas.
  logToolCalls(
    server,
    assistant.id,
    allTools.map(({ name }) => name),
  );
  // Después del registro, para que una llamada frenada deje su línea; antes del permiso, para que también cuente.
  limitToolCalls(server, callLimit, assistant.id);
  for (const tool of tools) tool.register(server, context);
  if (!assistant.canRecord) explainRecording(server);
  return server;
}

/** Sin permiso, las de registrar no están en la lista. Si aun así las llama, sabe por qué no, en vez de «no existe». */
function explainRecording(server: McpServer) {
  server.server.use("tools/call", async (request, context, next) => {
    const name = String(request.params?.name);
    return recordTools.some((tool) => tool.name === name)
      ? failure(name, recordingNotAllowed())
      : next(request, context);
  });
}
