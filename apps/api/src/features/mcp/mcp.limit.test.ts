import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, type MockInstance, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { assistantOf } from "./test/assistant-of.ts";
import { brokenCallLimit, callLimitOf } from "./test/call-limit.ts";
import { connect } from "./test/connect.ts";
import { type Recorded, recorderOf } from "./test/recorder.ts";

const TOO_MANY_CALLS = {
  error: "too_many_calls",
  message:
    "No se hizo esta llamada: van demasiadas en un minuto. No se guardó nada. Espera un minuto y vuelve a intentar.",
};

let my: Ledger;
let logged: MockInstance<typeof console.log>;
let failed: MockInstance<typeof console.error>;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
  failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const callLines = () =>
  logged.mock.calls
    .map(([line]) => line as Record<string, unknown>)
    .filter((line) => line?.event === "mcp_tool_call");

test("al pasar el límite, la herramienta responde too_many_calls", async () => {
  const { binding } = callLimitOf(1);
  const mcp = await assistantOf(my, { bindings: { MCP_RATE_LIMIT: binding } });

  const first = await mcp.use("list_accounts");
  const second = await mcp.use("list_accounts");

  expect([first.isError, second]).toEqual([false, { isError: true, body: TOO_MANY_CALLS }]);
});

test("una llamada rechazada por permiso también gasta el límite", async () => {
  const { binding } = callLimitOf(1);
  const mcp = await assistantOf(my, { canRecord: false, bindings: { MCP_RATE_LIMIT: binding } });

  const denied = await mcp.use("record_expense", {});
  const next = await mcp.use("list_accounts");

  expect([denied.body.error, next.body.error]).toEqual(["recording_not_allowed", "too_many_calls"]);
});

test("una herramienta que no existe también gasta el límite", async () => {
  const { binding } = callLimitOf(1);
  const mcp = await assistantOf(my, { bindings: { MCP_RATE_LIMIT: binding } });
  await mcp.use("no_existe").catch(() => undefined);

  const next = await mcp.use("list_accounts");

  expect(next.body.error).toBe("too_many_calls");
});

test("un alta frenada no guarda nada y, repetida después con la misma clave, se guarda una sola vez", async () => {
  const { binding, setLimit } = callLimitOf(0);
  const mcp = await recorderOf(my, { bindings: { MCP_RATE_LIMIT: binding } });
  const expense = mcp.expense();
  const stopped = await mcp.use("record_expense", expense);
  setLimit(Number.POSITIVE_INFINITY);

  const first = await mcp.use<Recorded>("record_expense", expense);
  const again = await mcp.use<Recorded>("record_expense", expense);

  expect([stopped.body.error, first.body.already_recorded, again.body.already_recorded]).toEqual([
    "too_many_calls",
    false,
    true,
  ]);
});

test("un asistente frenado no afecta a otro de la misma persona ni a la app", async () => {
  const { binding } = callLimitOf(1);
  const bindings = { MCP_RATE_LIMIT: binding };
  const looping = await assistantOf(my, { name: "Claude", bindings });
  await looping.use("list_accounts");
  const stopped = await looping.use("list_accounts");
  const other = await assistantOf(my, { name: "ChatGPT", bindings });
  const app = await signedInClient("bea", env.DB, bindings);

  const otherReply = await other.use("list_accounts");
  const appReply = await app.call("GET", "/accounts");

  expect([stopped.body.error, otherReply.isError, appReply.status]).toEqual([
    "too_many_calls",
    false,
    200,
  ]);
});

test("cambiar el token no reinicia la cuenta", async () => {
  const { binding } = callLimitOf(1);
  const bindings = { MCP_RATE_LIMIT: binding };
  const mcp = await assistantOf(my, { bindings });
  await mcp.use("list_accounts");
  const { body } = await mcp.changeToken(mcp.id, { tokenVersion: 1, expiresInDays: 90 });
  const withNewToken = await connect(`${body.token}`, { bindings });

  const reply = await withNewToken.use("list_accounts");

  expect(reply.body.error).toBe("too_many_calls");
});

test("listar herramientas no gasta el límite", async () => {
  const { binding, keys } = callLimitOf(1);
  const mcp = await assistantOf(my, { bindings: { MCP_RATE_LIMIT: binding } });
  await mcp.tools();
  await mcp.tools();

  const reply = await mcp.use("list_accounts");

  expect([reply.isError, keys]).toEqual([false, [mcp.id]]);
});

test("si el binding falla, la herramienta responde normalmente y el fallo queda registrado", async () => {
  const mcp = await assistantOf(my, { bindings: { MCP_RATE_LIMIT: brokenCallLimit } });

  const reply = await mcp.use("list_accounts");

  expect(reply.isError).toBe(false);
  expect(failed).toHaveBeenCalledWith("No se pudo revisar el límite de llamadas de /mcp", {
    assistantId: mcp.id,
    name: "Error",
    message: "rate limiter unavailable",
  });
});

test("una llamada frenada queda en los logs con outcome too_many_calls", async () => {
  const { binding } = callLimitOf(0);
  const mcp = await assistantOf(my, { bindings: { MCP_RATE_LIMIT: binding } });

  await mcp.use("list_accounts");

  expect(callLines()).toEqual([
    expect.objectContaining({
      assistantId: mcp.id,
      tool: "list_accounts",
      outcome: "too_many_calls",
    }),
  ]);
});
