import { request } from "@playwright/test";

type Reply = {
  /** Cada herramienta contesta con lo suyo; aquí solo va lo que leen las pruebas. */
  summary?: string;
  error?: unknown;
  accounts?: { id: string; name: string }[];
  categories?: { id: string; name: string }[];
};

/** Un asistente de verdad: solo trae su token, sin la sesión de la persona. */
export async function callTool(origin: string, token: string, name: string, args: object = {}) {
  const client = await request.newContext({ storageState: { cookies: [], origins: [] } });
  const response = await client.post(`${origin}/mcp`, {
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  const status = response.status();
  const text = await response.text();
  await client.dispose();
  if (status !== 200) return { status, reply: {} };
  // La respuesta llega como JSON o como el único evento de un `text/event-stream`.
  const message = JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text) as {
    result: { content: { text: string }[] };
  };
  // Los datos van en el último renglón; antes puede venir lo que el asistente dice primero.
  const answer = message.result.content[0]?.text ?? "{}";
  return { status, reply: JSON.parse(answer.slice(answer.lastIndexOf("\n") + 1)) as Reply };
}
