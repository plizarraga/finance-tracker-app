import type { D1Database } from "@cloudflare/workers-types";
import type {
  CallToolResult,
  McpServer,
  StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import type { z } from "zod";
import es from "zod/v4/locales/es.js";
import { ApiError, errorBody } from "../../core/errors/api-error.ts";
import { describeError } from "../../core/errors/describe-error.ts";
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

/** `summary` es la frase de la respuesta, según `docs/copy.md`; lo demás, los datos. */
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
  /**
   * Su frase es para la persona: cada respuesta le pide al asistente decirla primero y, en `after`, qué va después. Va
   * en la respuesta porque lo que se lee al conectar no siempre se sigue y solo cambia al reconectar.
   */
  tellFirst?: { after?: string };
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

const textBlock = (text: string) => [{ type: "text" as const, text }];
const textOf = (body: object) => textBlock(JSON.stringify(body));

/** Un nombre puede traer saltos de línea: en un solo renglón no puede fingir una sección, como «Datos:». */
const inOneLine = (phrase: string) => phrase.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ");

/** Va todo en un solo bloque porque no sabemos si todos los clientes leen varios. */
const leadingWith = (result: ToolResult, after?: string) =>
  textBlock(
    [
      `Dile esto primero a la persona, tal cual: ${inOneLine(result.summary)}`,
      ...(after ? [after] : []),
      `Datos:\n${JSON.stringify(result)}`,
    ].join("\n\n"),
  );

export function defineTool<Input extends z.ZodType>({
  name,
  effect,
  input,
  tellFirst,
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
            const result = await call(context, args);
            return {
              content: tellFirst ? leadingWith(result, tellFirst.after) : textOf(result),
            };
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

/** El código de una respuesta, para los logs: `ok`, el de `failure` o, si la biblioteca respondió texto suelto, el general. */
export function outcomeOf({ content, isError }: CallToolResult): string {
  if (!isError) return "ok";
  const [block] = content;
  try {
    const { error } = JSON.parse(block?.type === "text" ? block.text : "") as { error?: unknown };
    if (typeof error === "string") return error;
  } catch {
    // No lo armó `failure`.
  }
  return INTERNAL_ERROR;
}

export const INTERNAL_ERROR = errorBody(500).error.code;

/** Un error de una regla se explica tal cual; uno inesperado solo queda en el registro. */
function explain(tool: string, error: unknown): { error: string; message: string } {
  if (error instanceof ApiError) return { error: error.code, message: error.message };
  const described = error instanceof Error ? describeError(error) : { name: "Error", message: "" };
  console.error("Error sin atrapar en una herramienta", { tool, ...described });
  const { error: body } = errorBody(500);
  return { error: body.code, message: body.message };
}
