import { env } from "cloudflare:workers";
import { buildNewAssistant, uniqueId } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createAssistants } from "./test/assistants.ts";

let ana: ReturnType<typeof createAssistants>;
beforeEach(async () => {
  ana = createAssistants(await signedInClient("ana"));
});

test("un asistente nuevo recibe su token y empieza sin permiso de registrar", async () => {
  const body = buildNewAssistant({ name: "Claude", timeZone: "America/Hermosillo" });

  const res = await ana.create(body);

  expect(res.status).toBe(201);
  expect(res.body.token).toMatch(/^ftmcp_[\w-]{43}$/);
  expect(res.body.assistant).toMatchObject({
    name: "Claude",
    timeZone: "America/Hermosillo",
    canRecord: false,
    lastUsedAt: null,
    revokedAt: null,
  });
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

test("el mismo id con otros datos se rechaza", async () => {
  const id = uniqueId();
  await ana.create(buildNewAssistant({ id, name: "Claude" }));

  const res = await ana.create(buildNewAssistant({ id, name: "n8n" }));

  expect(res).toMatchObject(failsWith(409, "id_already_used"));
});

test.each([
  ["una zona horaria que no existe", { timeZone: "America/Ningún_Lugar" }],
  ["un nombre vacío", { name: " " }],
  ["permiso de registrar desde el alta", { canRecord: true }],
])("no se crea un asistente con %s", async (_case, change) => {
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

test("otra persona no ve, no cambia ni revoca un asistente ajeno", async () => {
  const beto = createAssistants(await signedInClient("beto"));
  const { id } = await ana.connect({});

  const replies = [await beto.edit(id, { canRecord: true }), await beto.revoke(id)];

  expect(replies).toMatchObject([
    failsWith(404, "assistant_not_found"),
    failsWith(404, "assistant_not_found"),
  ]);
  expect(await beto.list()).toEqual([]);
  expect(await ana.list()).toMatchObject([{ canRecord: false, revokedAt: null }]);
});
