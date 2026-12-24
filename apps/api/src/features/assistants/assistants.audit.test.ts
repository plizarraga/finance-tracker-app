import { env } from "cloudflare:workers";
import { buildNewAssistant, uniqueId } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { auditedBy, auditLogOf } from "../../test/audit-log.ts";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { hashToken } from "./assistant-token.ts";
import { createAssistants } from "./test/assistants.ts";

const NOW = new Date("2026-03-10T18:00:00Z");
const DAY_MS = 86_400_000;
const NEW_ASSISTANT = buildNewAssistant({
  id: uniqueId(),
  name: "Claude",
  timeZone: "America/Hermosillo",
  expiresInDays: 90,
});
/** Cómo guarda la bitácora ese asistente recién conectado. */
const SAVED = {
  name: "Claude",
  timeZone: "America/Hermosillo",
  canRecord: false,
  tokenVersion: 1,
  expiresInDays: 90,
  expiresAt: NOW.getTime() + 90 * DAY_MS,
  connected: true,
};

let ana: TestClient;
let my: ReturnType<typeof createAssistants>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ana = await signedInClient("ana");
  my = createAssistants(ana);
});
afterEach(() => {
  vi.useRealTimers();
});

/** Conecta el asistente y devuelve su id. */
const connected = async () => (await my.create(NEW_ASSISTANT)).body.assistant.id;

test("conectar un asistente deja cómo quedó", async () => {
  const { result, added } = await auditedBy(ana, () => my.create(NEW_ASSISTANT));

  const { id } = result.body.assistant;
  expect(added).toEqual([
    { who: "person", what: "assistant.create", id, before: null, after: SAVED },
  ]);
});

test.each([
  ["su nombre", { name: "Otro" }],
  ["su permiso", { canRecord: true }],
])("cambiar %s guarda cómo era y cómo quedó", async (_what, change) => {
  const id = await connected();

  const { added } = await auditedBy(ana, () => my.edit(id, change));

  expect(added).toEqual([
    { who: "person", what: "assistant.edit", id, before: SAVED, after: { ...SAVED, ...change } },
  ]);
});

test("cambiar su token deja cuál es y cuándo caduca", async () => {
  const id = await connected();

  const { added } = await auditedBy(ana, () =>
    my.changeToken(id, { tokenVersion: 1, expiresInDays: null }),
  );

  const after = { ...SAVED, tokenVersion: 2, expiresInDays: null, expiresAt: null };
  expect(added).toEqual([
    { who: "person", what: "assistant.change_token", id, before: SAVED, after },
  ]);
});

test("desconectarlo y eliminarlo dejan una fila cada uno", async () => {
  const id = await connected();

  const { added } = await auditedBy(ana, async () => {
    await my.revoke(id);
    await my.remove(id);
  });

  const revoked = { ...SAVED, connected: false };
  expect(added).toEqual([
    { who: "person", what: "assistant.disconnect", id, before: SAVED, after: revoked },
    { who: "person", what: "assistant.delete", id, before: revoked, after: null },
  ]);
});

test("ni el token, ni su huella, ni el correo o la contraseña quedan en la bitácora", async () => {
  const { body } = await my.create(NEW_ASSISTANT);
  const { id } = body.assistant;
  const changed = await my.changeToken(id, { tokenVersion: 1, expiresInDays: 90 });
  await my.revoke(id);
  await my.remove(id);

  const tokens = [body.token ?? "", changed.body.token ?? ""];
  const hashes = await Promise.all(tokens.map(hashToken));
  const password = await env.DB.prepare("SELECT password FROM account").first<string>("password");
  const written = JSON.stringify(await auditLogOf(ana));
  const secrets = [...tokens, ...hashes, password ?? "", "ana@example.com"];

  expect(secrets.filter((secret) => secret === "")).toEqual([]);
  expect(secrets.filter((secret) => written.includes(secret))).toEqual([]);
});

describe("lo que no cambia nada no deja fila", () => {
  test.each<[string, number, (id: string) => Promise<{ status: number }>]>([
    ["repetir el alta", 200, () => my.create(NEW_ASSISTANT)],
    ["guardar lo que ya tenía", 200, (id) => my.edit(id, { name: "Claude" })],
    [
      "reemplazar un token que ya no es el vigente",
      409,
      (id) => my.changeToken(id, { tokenVersion: 7, expiresInDays: 90 }),
    ],
    ["eliminar uno que sigue conectado", 422, (id) => my.remove(id)],
  ])("%s", async (_case, status, action) => {
    const id = await connected();

    const { result, added } = await auditedBy(ana, () => action(id));

    expect(result.status).toBe(status);
    expect(added).toEqual([]);
  });

  test("desconectarlo otra vez", async () => {
    const id = await connected();
    await my.revoke(id);

    const { result, added } = await auditedBy(ana, () => my.revoke(id));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("eliminarlo otra vez", async () => {
    const id = await connected();
    await my.revoke(id);
    await my.remove(id);

    const { added } = await auditedBy(ana, () => my.remove(id));

    expect(added).toEqual([]);
  });
});
