import { McpServer } from "@modelcontextprotocol/server";
import { localDateIn } from "contract";
import { consultTools } from "./consult-tools.ts";
import { INSTRUCTIONS } from "./instructions.ts";
import { recordingNotAllowed } from "./mcp-errors.ts";
import { recordTools } from "./record-tools.ts";
import { failure, type ToolContext } from "./tool.ts";

export type Caller = Omit<ToolContext, "today">;

export function buildServer(caller: Caller): McpServer {
  const { assistant } = caller;
  const server = new McpServer(
    { name: "finance-tracker", title: "Finance Tracker", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  const context = { ...caller, today: localDateIn(new Date(), assistant.timeZone) };
  const tools = assistant.canRecord ? [...consultTools, ...recordTools] : consultTools;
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
