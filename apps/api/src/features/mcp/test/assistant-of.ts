import type { D1Database } from "@cloudflare/workers-types";
import { createAssistants } from "../../assistants/test/assistants.ts";
import type { Ledger } from "../../movements/test/ledger.ts";
import { connect } from "./connect.ts";

type Options = { canRecord?: boolean; timeZone?: string; db?: D1Database };

/** Un asistente de la dueña de ese libro, ya conectado a `/mcp`. */
export async function assistantOf({ client }: Ledger, { db, ...options }: Options = {}) {
  const assistants = createAssistants(client);
  const { id, token } = await assistants.connect({ canRecord: true, ...options });
  return { id, ...assistants, ...(await connect(token, { db })) };
}

export type ConnectedAssistant = Awaited<ReturnType<typeof assistantOf>>;
