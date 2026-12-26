import { env } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { uniqueId } from "contract/test";
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, beforeEach, expect, type MockInstance, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createAssistants } from "../assistants/test/assistants.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { connect, type Protocol } from "./test/connect.ts";
import { recorderOf } from "./test/recorder.ts";

const PROTOCOLS: Protocol[] = ["2025", "2026"];

let my: Ledger;
let logged: MockInstance<typeof console.log>;
let failed: MockInstance<typeof console.error>;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
  failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

/** Las líneas de las llamadas a herramientas, sin las demás que se registren. */
const callLines = () =>
  logged.mock.calls
    .map(([line]) => line as Record<string, unknown>)
    .filter((line) => line?.event === "mcp_tool_call");

/** De esos textos, los que aparecen en algo de lo registrado. */
const foundInLogs = (texts: string[]) => {
  const everything = JSON.stringify([logged.mock.calls, failed.mock.calls]);
  return texts.filter((text) => everything.includes(text));
};

/**
 * La misma base, cuyo `batch` falla como una consulta de Drizzle con esos parámetros. Las herramientas no pasan por
 * Drizzle, pero `describeError` debe valer para cualquier error.
 */
const failingBatch = (db: D1Database, params: unknown[]): D1Database =>
  new Proxy(db, {
    get(target, key) {
      if (key === "batch") {
        return () =>
          Promise.reject(
            new DrizzleQueryError("insert into movements values (?)", params, new Error("falla")),
          );
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

test.each(PROTOCOLS)(
  "con el protocolo de %s, una consulta correcta deja su línea",
  async (protocol) => {
    const mcp = await recorderOf(my, { protocol });

    const reply = await mcp.reply("list_accounts");

    expect(callLines()).toEqual([
      {
        event: "mcp_tool_call",
        assistantId: mcp.id,
        tool: "list_accounts",
        outcome: "ok",
        durationMs: expect.any(Number),
        resultSize: reply.text.length,
      },
    ]);
  },
);

test.each(PROTOCOLS)("con el protocolo de %s, un alta correcta deja su línea", async (protocol) => {
  const mcp = await recorderOf(my, { protocol });

  const reply = await mcp.reply("record_expense", mcp.expense());

  expect(callLines()).toEqual([
    {
      event: "mcp_tool_call",
      assistantId: mcp.id,
      tool: "record_expense",
      outcome: "ok",
      durationMs: expect.any(Number),
      resultSize: reply.text.length,
    },
  ]);
});

test.each(
  PROTOCOLS.flatMap(
    (protocol) =>
      [
        [protocol, "datos inválidos", true, { amount: 12.3 }, "invalid_request"],
        [protocol, "una regla", true, { account_id: uniqueId() }, "account_not_found"],
        [protocol, "la falta de permiso", false, {}, "recording_not_allowed"],
      ] as const,
  ),
)(
  "con el protocolo de %s, %s deja su código",
  async (protocol, _case, canRecord, change, outcome) => {
    const mcp = await recorderOf(my, { protocol, canRecord });

    const reply = await mcp.reply("record_expense", mcp.expense(change));

    expect(callLines()).toEqual([
      expect.objectContaining({
        assistantId: mcp.id,
        tool: "record_expense",
        outcome,
        resultSize: reply.text.length,
      }),
    ]);
  },
);

test.each(PROTOCOLS)(
  "con el protocolo de %s, un error inesperado deja su línea y conserva su aviso de error",
  async (protocol) => {
    const mcp = await recorderOf(my, { protocol });
    await env.DB.prepare(
      "CREATE TRIGGER falla BEFORE INSERT ON movements BEGIN SELECT RAISE(ABORT, 'falla'); END",
    ).run();

    const reply = await mcp.use("record_expense", mcp.expense());

    expect(reply).toMatchObject({ isError: true, body: { error: "internal_error" } });
    expect(callLines()).toEqual([
      expect.objectContaining({ tool: "record_expense", outcome: "internal_error" }),
    ]);
    expect(failed).toHaveBeenCalledWith(
      "Error sin atrapar en una herramienta",
      expect.objectContaining({ tool: "record_expense" }),
    );
  },
);

test("los parámetros de una consulta de Drizzle que falla no llegan a los logs", async () => {
  const mcp = await recorderOf(my, { db: failingBatch(env.DB, ["parametro-inventado"]) });

  await mcp.reply("record_expense", mcp.expense());

  expect(foundInLogs(["Failed query", "parametro-inventado"])).toEqual(["Failed query"]);
});

test.each(PROTOCOLS)(
  "con el protocolo de %s, una herramienta que no existe deja «unknown», sin el nombre que mandó el cliente",
  async (protocol) => {
    const mcp = await recorderOf(my, { protocol });

    const rejection = await mcp.reply("borrar_todo_secreto").catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Error);
    expect(callLines()).toEqual([
      expect.objectContaining({ assistantId: mcp.id, tool: "unknown", outcome: "tool_not_found" }),
    ]);
    expect(foundInLogs(["borrar_todo_secreto"])).toEqual([]);
  },
);

test("lo registrado de un alta no lleva el token, el monto, el nombre ni la nota", async () => {
  const { token } = await createAssistants(my.client).connect({ canRecord: true });
  const mcp = await connect(token);

  await mcp.use("record_expense", {
    idempotency_key: uniqueId(),
    amount: "987.65",
    account_id: my.bank,
    category_id: my.food,
    name: "Tamales de Doña Lupe",
    note: "Para la posada del trabajo",
  });

  expect(callLines()).toHaveLength(1);
  expect(foundInLogs([token, "987.65", "98765", "Tamales de Doña Lupe", "posada"])).toEqual([]);
});

test("listar herramientas no deja ninguna línea", async () => {
  const mcp = await recorderOf(my);

  await mcp.toolNames();

  expect(callLines()).toEqual([]);
});
