import type { RateLimit } from "@cloudflare/workers-types";
import type { McpServer } from "@modelcontextprotocol/server";
import { describeError } from "../../core/errors/describe-error.ts";
import { tooManyCalls } from "./mcp-errors.ts";
import { failure } from "./tool.ts";

/**
 * Frena a un asistente que llama demasiadas herramientas seguidas (ADR 0012). La llave es su `id`, no su token: cambiarlo
 * no reinicia la cuenta. Se revisa antes de la herramienta, así que una llamada frenada no lee ni guarda nada y un alta
 * se puede repetir después con la misma clave. Si el binding falla, la llamada pasa: es un freno, no un permiso.
 */
export function limitToolCalls(server: McpServer, callLimit: RateLimit, assistantId: string) {
  server.server.use("tools/call", async (request, context, next) => {
    try {
      const { success } = await callLimit.limit({ key: assistantId });
      if (!success) return failure(String(request.params?.name), tooManyCalls());
    } catch (error) {
      const described =
        error instanceof Error ? describeError(error) : { name: "Error", message: "" };
      console.error("No se pudo revisar el límite de llamadas de /mcp", {
        assistantId,
        ...described,
      });
    }
    return next(request, context);
  });
}
