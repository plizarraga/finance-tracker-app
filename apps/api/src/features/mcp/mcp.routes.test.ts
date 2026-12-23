import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createAssistants } from "../assistants/test/assistants.ts";
import { connect, type Protocol, requestMcp } from "./test/connect.ts";

const UNKNOWN_TOKEN = `ftmcp_${"a".repeat(43)}`;

let ana: TestClient;
let assistants: ReturnType<typeof createAssistants>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  assistants = createAssistants(ana);
});
afterEach(() => vi.useRealTimers());

test.each<Protocol>(["2025", "2026"])(
  "un cliente con el protocolo de %s lista las herramientas y usa una",
  async (protocol) => {
    const { token } = await assistants.connect({});
    const mcp = await connect(token, { protocol });

    const names = await mcp.toolNames();
    const reply = await mcp.use("list_accounts");

    expect(names).toContain("list_accounts");
    expect(reply).toMatchObject({ isError: false, body: { accounts: [] } });
  },
);

test.each([
  ["sin token", {}, 'Bearer realm="mcp"'],
  [
    "con un token que no existe",
    { authorization: `Bearer ${UNKNOWN_TOKEN}` },
    'Bearer realm="mcp", error="invalid_token"',
  ],
  [
    "con algo que no es un token",
    { authorization: "Bearer hola" },
    'Bearer realm="mcp", error="invalid_token"',
  ],
  [
    "con «Bearer» dos veces",
    { authorization: `Bearer Bearer ${UNKNOWN_TOKEN}` },
    'Bearer realm="mcp"',
  ],
  ["con otro tipo de credencial", { authorization: "Basic YTpi" }, 'Bearer realm="mcp"'],
])("no se entra a /mcp %s", async (_case, headers: Record<string, string>, challenge) => {
  const res = await requestMcp(headers);

  expect(res.status).toBe(401);
  expect(res.headers.get("www-authenticate")).toBe(challenge);
  expect(res.headers.get("cache-control")).toBe("no-store");
});

test("el token de un asistente desconectado deja de servir en la siguiente petición", async () => {
  const { id, token } = await assistants.connect({});
  const headers = { authorization: `Bearer ${token}` };
  const before = await requestMcp(headers);
  await assistants.revoke(id);

  const after = await requestMcp(headers);

  expect([before.status, after.status]).toEqual([200, 401]);
});

test("al cambiar el token, el de antes deja de servir en la siguiente petición y el nuevo entra", async () => {
  const { id, token } = await assistants.connect({});
  const { body } = await assistants.changeToken(id, { tokenVersion: 1, expiresInDays: 90 });

  const old = await requestMcp({ authorization: `Bearer ${token}` });
  const current = await requestMcp({ authorization: `Bearer ${body.token}` });

  expect([old.status, current.status]).toEqual([401, 200]);
});

test("uno caducado vuelve a entrar al cambiarle el token", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T18:00:00Z") });
  const { id } = await assistants.connect({ expiresInDays: 90 });
  vi.setSystemTime(new Date("2026-09-10T18:00:00Z"));
  const { body } = await assistants.changeToken(id, { tokenVersion: 1, expiresInDays: 90 });

  const res = await requestMcp({ authorization: `Bearer ${body.token}` });

  expect(res.status).toBe(200);
});

test("de dos cambios de token a la vez, el token que se recibió es el que sirve", async () => {
  const { id } = await assistants.connect({});
  const change = { tokenVersion: 1, expiresInDays: 90 } as const;
  const replies = await Promise.all([
    assistants.changeToken(id, change),
    assistants.changeToken(id, change),
  ]);
  const received = replies.flatMap(({ body }) => body.token ?? []);

  const res = await requestMcp({ authorization: `Bearer ${received[0]}` });

  expect(received).toHaveLength(1);
  expect(res.status).toBe(200);
});

test("un token deja de servir en el instante en que caduca", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T18:00:00Z") });
  const { token } = await assistants.connect({ expiresInDays: 90 });
  const useAt = async (time: string) => {
    vi.setSystemTime(new Date(time));
    return (await requestMcp({ authorization: `Bearer ${token}` })).status;
  };

  const statuses = [
    await useAt("2026-06-08T17:59:59.999Z"),
    await useAt("2026-06-08T18:00:00.000Z"),
  ];

  expect(statuses).toEqual([200, 401]);
});

test("un token sin plazo sigue sirviendo años después", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T18:00:00Z") });
  const { token } = await assistants.connect({ expiresInDays: null });
  vi.setSystemTime(new Date("2036-03-10T18:00:00Z"));

  const res = await requestMcp({ authorization: `Bearer ${token}` });

  expect(res.status).toBe(200);
});

test("uno caducado se rechaza con lo mismo que uno desconectado y que uno que no existe", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T18:00:00Z") });
  const expired = await assistants.connect({ expiresInDays: 90 });
  const revoked = await assistants.connect({ expiresInDays: null });
  await assistants.revoke(revoked.id);
  vi.setSystemTime(new Date("2026-09-10T18:00:00Z"));
  const rejectionOf = async (token: string) => {
    const res = await requestMcp({ authorization: `Bearer ${token}` });
    return [res.status, await res.text(), res.headers.get("www-authenticate")];
  };

  const unknown = await rejectionOf(UNKNOWN_TOKEN);

  expect(unknown[0]).toBe(401);
  expect(await rejectionOf(expired.token)).toEqual(unknown);
  expect(await rejectionOf(revoked.token)).toEqual(unknown);
});

test("la cookie de la sesión no sirve en /mcp", async () => {
  const res = await requestMcp({ cookie: ana.cookie, origin: "http://app.test" });

  expect(res.status).toBe(401);
});

test("el token de un asistente no sirve en la API de la app", async () => {
  const { token } = await assistants.connect({ canRecord: true });

  const status = await ana.statusWith({ authorization: `Bearer ${token}` }, "/accounts");

  expect(status).toBe(401);
});

test("una petición demasiado grande se rechaza", async () => {
  const { token } = await assistants.connect({});

  const res = await requestMcp({ authorization: `Bearer ${token}` }, "x".repeat(70_000));

  expect(res.status).toBe(413);
});

test("el último uso se guarda a lo más una vez por hora", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T18:00:00Z") });
  const { token } = await assistants.connect({});
  const headers = { authorization: `Bearer ${token}` };
  const useAt = async (time: string) => {
    vi.setSystemTime(new Date(time));
    await requestMcp(headers);
    return (await assistants.list())[0]?.lastUsedAt;
  };

  const uses = [
    await useAt("2026-03-10T18:00:00Z"),
    await useAt("2026-03-10T18:59:59Z"),
    await useAt("2026-03-10T19:00:00Z"),
  ];

  expect(uses).toEqual([
    Date.parse("2026-03-10T18:00:00Z"),
    Date.parse("2026-03-10T18:00:00Z"),
    Date.parse("2026-03-10T19:00:00Z"),
  ]);
});

test("un fallo inesperado no revela lo que pasó por dentro ni deja el token en los logs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { token } = await assistants.connect({});
  await env.DB.prepare("ALTER TABLE accounts RENAME COLUMN sort_order TO otra").run();
  const mcp = await connect(token);

  const reply = await mcp.use("list_accounts");
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();

  expect(reply).toEqual({
    isError: true,
    body: { error: "internal_error", message: "Algo falló de nuestro lado. Vuelve a intentar." },
  });
  expect(logged).toContain("list_accounts");
  expect(logged).not.toContain(token);
});
