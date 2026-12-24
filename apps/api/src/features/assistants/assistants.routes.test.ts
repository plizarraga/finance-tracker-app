import { env } from "cloudflare:workers";
import { type AssistantBody, buildNewAssistant, uniqueId } from "contract/test";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createAssistants } from "./test/assistants.ts";

const NOW = Date.parse("2026-03-10T18:00:00Z");
const TOKEN = /^ftmcp_[\w-]{43}$/;

let ana: ReturnType<typeof createAssistants>;
beforeEach(async () => {
  ana = createAssistants(await signedInClient("ana"));
});
afterEach(() => vi.useRealTimers());

test("un asistente nuevo recibe su token y empieza sin permiso de registrar", async () => {
  const body = buildNewAssistant({ name: "Claude", timeZone: "America/Hermosillo" });

  const res = await ana.create(body);

  expect(res.status).toBe(201);
  expect(res.body.token).toMatch(TOKEN);
  expect(res.body.assistant).toMatchObject({
    name: "Claude",
    timeZone: "America/Hermosillo",
    canRecord: false,
    lastUsedAt: null,
    revokedAt: null,
  });
});

test.each([
  ["30 días", 30, Date.parse("2026-04-09T18:00:00Z")],
  ["60 días", 60, Date.parse("2026-05-09T18:00:00Z")],
  ["90 días", 90, Date.parse("2026-06-08T18:00:00Z")],
  ["1 año", 365, Date.parse("2027-03-10T18:00:00Z")],
  ["Nunca", null, null],
] as const)("con el plazo «%s» se sabe cuándo caduca", async (_name, expiresInDays, expiresAt) => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });

  const res = await ana.create(buildNewAssistant({ expiresInDays }));

  expect(res.body.assistant).toMatchObject({ expiresInDays, expiresAt });
});

test("la base no guarda el token, solo su SHA-256", async () => {
  const { token } = await ana.connect({});

  const row = await env.DB.prepare("SELECT * FROM assistants").first();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));

  expect(row).toMatchObject({ token_hash: Buffer.from(digest).toString("hex") });
  expect(JSON.stringify(row)).not.toContain(token);
});

test("repetir el alta no crea otro asistente ni vuelve a mostrar un token", async () => {
  const body = buildNewAssistant({ id: uniqueId() });
  const first = await ana.create(body);

  const repeated = await ana.create(body);

  expect(repeated).toEqual({
    status: 200,
    body: { assistant: first.body.assistant, token: null },
  });
  expect(await ana.list()).toHaveLength(1);
});

test.each<Partial<AssistantBody>>([{ name: "n8n" }, { expiresInDays: null }])(
  "el mismo id con otros datos se rechaza: %o",
  async (change) => {
    const body = buildNewAssistant({ id: uniqueId(), name: "Claude", expiresInDays: 90 });
    await ana.create(body);

    const res = await ana.create({ ...body, ...change });

    expect(res).toMatchObject(failsWith(409, "id_already_used"));
  },
);

test.each([
  ["una zona horaria que no existe", { timeZone: "America/Ningún_Lugar" }],
  ["un nombre vacío", { name: " " }],
  ["permiso de registrar desde el alta", { canRecord: true }],
  ["un plazo que no se ofrece", { expiresInDays: 91 }],
])("no se crea un asistente con %s", async (_case, change: object) => {
  const body = { ...buildNewAssistant(), ...change };

  const res = await ana.create(body);

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});

test("la lista trae los asistentes de la persona, también los desconectados, sin su token", async () => {
  const { id, token } = await ana.connect({ name: "Claude" });
  await ana.revoke(id);

  const assistants = await ana.list();

  expect(assistants).toMatchObject([{ id, name: "Claude", revokedAt: expect.any(Number) }]);
  expect(JSON.stringify(assistants)).not.toContain(token);
});

test.each([{ name: "Otro nombre" }, { canRecord: true }])(
  "se cambia solo lo que se manda: %o",
  async (change) => {
    const { id } = await ana.connect({ name: "Claude" });
    const [before] = await ana.list();

    const res = await ana.edit(id, change);

    expect(res).toEqual({ status: 200, body: { ...before, ...change } });
    expect(await ana.list()).toEqual([res.body]);
  },
);

test("revocar dos veces deja la primera fecha", async () => {
  const { id } = await ana.connect({});
  const first = await ana.revoke(id);

  const second = await ana.revoke(id);

  expect(first.body.revokedAt).toEqual(expect.any(Number));
  expect(second).toEqual(first);
});

test("un asistente desconectado ya no se cambia", async () => {
  const { id } = await ana.connect({});
  await ana.revoke(id);

  const res = await ana.edit(id, { canRecord: true });

  expect(res).toMatchObject(failsWith(422, "assistant_revoked"));
});

test("cambiar el token da otro y conserva nombre, permiso, zona y último uso", async () => {
  const { id, token } = await ana.connect({ name: "Claude", canRecord: true, expiresInDays: null });
  const [before] = await ana.list();

  const res = await ana.changeToken(id, { tokenVersion: 1, expiresInDays: null });

  expect(res).toEqual({
    status: 200,
    body: { assistant: { ...before, tokenVersion: 2 }, token: expect.stringMatching(TOKEN) },
  });
  expect(res.body.token).not.toBe(token);
  expect(await ana.list()).toEqual([res.body.assistant]);
});

test.each([
  ["un plazo que no se ofrece", { expiresInDays: 91 }],
  ["sin decir el plazo", { expiresInDays: undefined }],
  ["una versión en cero", { tokenVersion: 0 }],
  ["una versión con decimales", { tokenVersion: 1.5 }],
  ["sin decir la versión", { tokenVersion: undefined }],
])("no se cambia el token con %s", async (_case, change: object) => {
  const { id } = await ana.connect({});

  const res = await ana.changeToken(id, { tokenVersion: 1, expiresInDays: 90, ...change });

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
  expect(await ana.list()).toMatchObject([{ tokenVersion: 1 }]);
});

test.each([
  ["el mismo plazo vuelve a contar", 90, Date.parse("2026-08-28T18:00:00Z")],
  ["se puede elegir uno más corto", 30, Date.parse("2026-06-29T18:00:00Z")],
  ["se puede elegir uno más largo", 365, Date.parse("2027-05-30T18:00:00Z")],
  ["se puede quitar la caducidad", null, null],
] as const)("al cambiar el token, %s", async (_case, expiresInDays, expiresAt) => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const { id } = await ana.connect({ expiresInDays: 90 });
  vi.setSystemTime(new Date("2026-05-30T18:00:00Z"));

  const res = await ana.changeToken(id, { tokenVersion: 1, expiresInDays });

  expect(res.body.assistant).toMatchObject({ expiresInDays, expiresAt });
});

test("dos cambios de token a la vez: solo uno recibe token, y el otro puede repetir", async () => {
  const { id } = await ana.connect({});
  const change = { tokenVersion: 1, expiresInDays: 90 } as const;

  const replies = await Promise.all([ana.changeToken(id, change), ana.changeToken(id, change)]);
  const again = await ana.changeToken(id, { ...change, tokenVersion: 2 });

  expect(replies.toSorted((a, b) => a.status - b.status)).toMatchObject([
    { status: 200, body: { token: expect.stringMatching(TOKEN) } },
    failsWith(409, "token_already_changed"),
  ]);
  expect(again).toMatchObject({ status: 200, body: { assistant: { tokenVersion: 3 } } });
});

test("a uno desconectado no se le cambia el token ni el nombre", async () => {
  const { id } = await ana.connect({ name: "Claude" });
  await ana.revoke(id);

  const replies = [
    await ana.changeToken(id, { tokenVersion: 1, expiresInDays: 90 }),
    await ana.edit(id, { name: "Otro" }),
  ];

  expect(replies).toMatchObject([
    failsWith(422, "assistant_revoked"),
    failsWith(422, "assistant_revoked"),
  ]);
  expect(await ana.list()).toMatchObject([{ name: "Claude", tokenVersion: 1 }]);
});

test("eliminar uno desconectado lo saca de la lista, y repetirlo no es error", async () => {
  const { id } = await ana.connect({});
  await ana.revoke(id);

  const replies = [await ana.remove(id), await ana.remove(id)];

  expect(replies.map(({ status }) => status)).toEqual([204, 204]);
  expect(await ana.list()).toEqual([]);
});

test("uno conectado no se elimina", async () => {
  const { id } = await ana.connect({});

  const res = await ana.remove(id);

  expect(res).toMatchObject(failsWith(422, "assistant_connected"));
  expect(await ana.list()).toMatchObject([{ id, revokedAt: null }]);
});

test("uno eliminado ya no se cambia, no recibe token ni regresa al repetir su alta", async () => {
  const body = buildNewAssistant({ id: uniqueId() });
  const { id } = (await ana.create(body)).body.assistant;
  await ana.revoke(id);
  await ana.remove(id);

  const replies = [
    await ana.edit(id, { name: "Otro" }),
    await ana.changeToken(id, { tokenVersion: 1, expiresInDays: 90 }),
    await ana.create(body),
  ];

  expect(replies).toMatchObject([
    failsWith(404, "assistant_not_found"),
    failsWith(404, "assistant_not_found"),
    failsWith(409, "id_already_used"),
  ]);
  expect(await ana.list()).toEqual([]);
});

test("otra persona no ve, no cambia, no revoca ni elimina un asistente ajeno", async () => {
  const beto = createAssistants(await signedInClient("beto"));
  const { id } = await ana.connect({});

  const replies = [
    await beto.edit(id, { canRecord: true }),
    await beto.changeToken(id, { tokenVersion: 1, expiresInDays: 90 }),
    await beto.revoke(id),
  ];

  expect(replies.map(({ status, body }) => [status, body.error?.code])).toEqual(
    Array(3).fill([404, "assistant_not_found"]),
  );
  expect(await beto.list()).toEqual([]);
  expect(await ana.list()).toMatchObject([{ canRecord: false, tokenVersion: 1, revokedAt: null }]);
});

test("eliminar el asistente desconectado de otra persona no le hace nada", async () => {
  const beto = createAssistants(await signedInClient("beto"));
  const { id } = await ana.connect({});
  await ana.revoke(id);

  await beto.remove(id);

  expect(await ana.list()).toMatchObject([{ id }]);
});
