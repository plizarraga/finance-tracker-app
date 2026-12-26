import { createAssistants } from "../../assistants/test/assistants.ts";
import type { Ledger } from "../../movements/test/ledger.ts";
import { type ConnectOptions, connect } from "./connect.ts";

type Options = ConnectOptions & {
  name?: string;
  canRecord?: boolean;
  timeZone?: string;
};

/** Un asistente de la dueña de ese libro, ya conectado a `/mcp`. */
export async function assistantOf(
  { client }: Ledger,
  { db, protocol, bindings, ...options }: Options = {},
) {
  const assistants = createAssistants(client);
  const { id, token } = await assistants.connect({ canRecord: true, ...options });
  return { id, ...assistants, ...(await connect(token, { db, protocol, bindings })) };
}

export type ConnectedAssistant = Awaited<ReturnType<typeof assistantOf>>;
