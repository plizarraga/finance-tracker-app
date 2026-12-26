import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { app } from "../../../app.ts";
import type { Env } from "../../../core/config/env.ts";

const URL_OF_MCP = "http://app.test/mcp";

/** `2026` usa el protocolo sin estado; `2025`, el que aún hablan muchos clientes. */
export type Protocol = "2025" | "2026";

/** Una petición suelta a `/mcp`, para lo que un cliente de verdad no deja ver. */
export const requestMcp = (headers: Record<string, string>, body: string = LIST_TOOLS) =>
  app.request(
    new Request(URL_OF_MCP, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body,
    }),
    undefined,
    env,
  );
const LIST_TOOLS = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

export type ConnectOptions = {
  protocol?: Protocol;
  db?: D1Database;
  /** Cambia lo que recibe el Worker, como el límite de llamadas. */
  bindings?: Partial<Env>;
};

/** Conecta un cliente MCP de verdad con ese token, sin salir de la prueba. */
export async function connect(
  token: string,
  { protocol = "2026", db = env.DB, bindings = {} }: ConnectOptions = {},
) {
  const client = new Client(
    { name: "cliente-de-prueba", version: "1.0.0" },
    { versionNegotiation: { mode: protocol === "2025" ? "legacy" : { pin: "2026-07-28" } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(URL_OF_MCP), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: async (url, init) => {
        const ctx = createExecutionContext();
        const request = new Request(url, init as RequestInit);
        const response = await app.request(
          request,
          undefined,
          { ...env, DB: db, ...bindings },
          ctx,
        );
        // Lo que queda para después de responder, como un aviso, también termina antes de seguir la prueba.
        await waitOnExecutionContext(ctx);
        return response;
      },
    }),
  );

  const reply = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError = false } = await client.callTool({ name, arguments: args });
    const [block, ...others] = content;
    if (block?.type !== "text" || others.length > 0) {
      throw new Error(`«${name}» no respondió con un solo bloque de texto`);
    }
    return { isError, text: block.text };
  };

  return {
    tools: async () => (await client.listTools()).tools,
    toolNames: async () => (await client.listTools()).tools.map(({ name }) => name).sort(),
    /** Llama una herramienta y da el texto tal como lo recibe el asistente. */
    reply,
    /** Llama una herramienta y lee sus datos. `T` es lo que la prueba espera leer; un error trae `error`. */
    async use<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}) {
      const { isError, text } = await reply(name, args);
      return { isError, body: dataOf(text) as T & { summary?: string } };
    },
  };
}

/** Los datos van en la última línea, con o sin una indicación antes. */
export const dataOf = (text: string): unknown => JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
