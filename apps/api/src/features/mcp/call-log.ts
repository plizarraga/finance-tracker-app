import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { INTERNAL_ERROR, outcomeOf } from "./tool.ts";

/** Lo que deja en los logs cada llamada a una herramienta. Nunca sus argumentos, su respuesta ni el mensaje de un error. */
type ToolCallLine = {
  event: "mcp_tool_call";
  assistantId: string;
  tool: string;
  outcome: string;
  durationMs: number;
  resultSize: number;
};

/** La biblioteca rechaza una herramienta que no existe lanzando un error, sin código nuestro. */
const TOOL_NOT_FOUND = "tool_not_found";

const sizeOf = ({ content }: CallToolResult) =>
  content.reduce((size, block) => size + (block.type === "text" ? block.text.length : 0), 0);

/**
 * Va primero, para ver también lo que se responde sin llegar a la herramienta: el límite de llamadas, la falta de
 * permiso y una herramienta que no existe. El nombre que no existe lo escribe el cliente: no se copia. En Workers el
 * reloj solo avanza con entrada y salida, así que `durationMs` mide sobre todo la espera de D1.
 */
export function logToolCalls(server: McpServer, assistantId: string, toolNames: string[]) {
  server.server.use("tools/call", async (request, context, next) => {
    const name = String(request.params?.name);
    const known = toolNames.includes(name);
    const started = performance.now();
    const log = (outcome: string, resultSize: number) =>
      console.log({
        event: "mcp_tool_call",
        assistantId,
        tool: known ? name : "unknown",
        outcome,
        durationMs: Math.round(performance.now() - started),
        resultSize,
      } satisfies ToolCallLine);
    try {
      const reply = (await next(request, context)) as CallToolResult;
      log(outcomeOf(reply), sizeOf(reply));
      return reply;
    } catch (error) {
      log(known ? INTERNAL_ERROR : TOOL_NOT_FOUND, 0);
      throw error;
    }
  });
}
