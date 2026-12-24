import type { D1Database } from "@cloudflare/workers-types";
import type { McpServer, StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";
import es from "zod/v4/locales/es.js";
import { ApiError, errorBody } from "../../core/errors/api-error.ts";
import type { AssistantIdentity } from "../assistants/assistants.repository.ts";
import type { AssistantNoticeAction } from "../notifications/notices.ts";

export type ToolContext = {
  db: D1Database;
  assistant: AssistantIdentity;
  /** El día en la zona del asistente. */
  today: string;
  /** Le avisa a la persona lo que se acaba de hacer. Se llama ya guardado; no se espera ni puede fallar. */
  notify: (action: AssistantNoticeAction) => void;
};

/** `summary` es la frase que se le lee tal cual a la persona, según `docs/copy.md`; lo demás, los datos. */
type ToolResult = { summary: string } & Record<string, unknown>;

/** Qué le hace a los datos. De aquí salen las anotaciones con las que un cliente decide si pide permiso. */
const EFFECTS = {
  read: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  add: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  change: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
};

type ToolDefinition<Input extends z.ZodType> = {
  name: string;
  title: string;
  description: string;
  effect: keyof typeof EFFECTS;
  input: Input;
  run: (context: ToolContext, input: z.output<Input>) => Promise<ToolResult>;
};

export type Tool = { name: string; register: (server: McpServer, context: ToolContext) => void };

const spanish = es().localeError;

const describeIssues = (error: z.ZodError) =>
  error.issues
    .map(({ path, message }) => (path.length > 0 ? `${path.join(".")}: ${message}` : message))
    .join("; ");

/**
 * El cliente ve el esquema de verdad, pero la validación corre en `run`: la de la biblioteca responde en inglés y
 * antes de llegar aquí.
 */
const announced = (input: z.ZodType): StandardSchemaWithJSON => ({
  "~standard": {
    ...input["~standard"],
    validate: (value) => ({ value }),
  },
});

const textOf = (body: object) => [{ type: "text" as const, text: JSON.stringify(body) }];

export function defineTool<Input extends z.ZodType>({
  name,
  effect,
  input,
  run,
  ...info
}: ToolDefinition<Input>): Tool {
  const call = async (context: ToolContext, args: unknown) => {
    const parsed = input.safeParse(args, { error: spanish });
    if (!parsed.success) {
      throw new ApiError(
        400,
        "invalid_request",
        `Revisa los datos. ${describeIssues(parsed.error)}`,
      );
    }
    return run(context, parsed.data);
  };
  return {
    name,
    register: (server, context) =>
      server.registerTool(
        name,
        {
          ...info,
          inputSchema: announced(input),
          annotations: { ...EFFECTS[effect], openWorldHint: false },
        },
        // Nada se puede escapar: la biblioteca le manda al cliente el mensaje de cualquier error.
        async (args) => {
          try {
            return { content: textOf(await call(context, args)) };
          } catch (error) {
            return failure(name, error);
          }
        },
      ),
  };
}

/** La respuesta de una herramienta que falló. */
export const failure = (tool: string, error: unknown) => ({
  content: textOf(explain(tool, error)),
  isError: true,
});

/** Un error de una regla se explica tal cual; uno inesperado solo queda en el registro. */
function explain(tool: string, error: unknown): { error: string; message: string } {
  if (error instanceof ApiError) return { error: error.code, message: error.message };
  const { name, message } = error instanceof Error ? error : { name: "Error", message: "" };
  console.error("Error sin atrapar en una herramienta", { tool, name, message });
  const { error: body } = errorBody(500);
  return { error: body.code, message: body.message };
}
