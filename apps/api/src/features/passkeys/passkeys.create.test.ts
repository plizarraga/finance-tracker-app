import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { silenceLog } from "../../test/silence-log.ts";
import { cookieFrom } from "../auth/test/auth.ts";
import { createAuthenticator, ONE_PASSWORD } from "./test/authenticator.ts";
import { type CreationOptions, passkeysOf } from "./test/passkeys.ts";

const HOUR = 60 * 60 * 1000;

let ana: TestClient;
let my: ReturnType<typeof passkeysOf>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = passkeysOf(ana);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const NOT_CREATED = {
  error: { code: "passkey_not_created", message: "No se creó la passkey. Vuelve a intentar." },
};
const NOT_FRESH = {
  error: { code: "session_not_fresh", message: "Vuelve a entrar para crear una passkey." },
};

/** Hace como si ana hubiera entrado hace ese tiempo. */
const signedInAgo = (ms: number) =>
  env.DB.prepare("UPDATE session SET created_at = ?2 WHERE user_id = ?1")
    .bind(ana.userId, Date.now() - ms)
    .run();

test("una passkey nueva dice dónde está guardada, desde dónde se creó y cuándo", async () => {
  const before = Date.now();

  const res = await my.create(await createAuthenticator({ aaguid: ONE_PASSWORD }), "iPhone");

  expect(res.status).toBe(204);
  const [passkey] = await my.list();
  expect(passkey).toMatchObject({ provider: "1Password", device: "iPhone" });
  expect(passkey?.createdAt).toBeGreaterThanOrEqual(before);
});

test("si no se reconoce quién la guarda ni desde dónde, no se inventa", async () => {
  const { passkey } = await my.add();

  expect(passkey).toMatchObject({ provider: null, device: null });
});

test("al crear se exige comprobar quién es, para este sitio y guardándola con la cuenta", async () => {
  const res = await my.askOptions();

  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toMatchObject({
    rp: { id: "app.test" },
    authenticatorSelection: { userVerification: "required", residentKey: "required" },
  });
});

test("las opciones dicen cuáles ya tiene, para no crear dos en el mismo lugar", async () => {
  const { authenticator } = await my.add();

  const { excludeCredentials } = await (await my.askOptions()).json<CreationOptions>();

  expect(excludeCredentials.map(({ id }) => id)).toEqual([authenticator.credentialId]);
});

test.each([
  ["sin comprobar quién es", { verifiesPerson: false }],
  ["hecha para otro sitio", { origin: "http://otra-app.test" }],
])("una passkey %s no se crea", async (_name, options) => {
  silenceLog();

  const res = await my.create(await createAuthenticator(options));

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual(NOT_CREATED);
  expect(await my.list()).toEqual([]);
});

test("la respuesta del navegador sirve una sola vez", async () => {
  const options = await my.askOptions();
  const authenticator = await createAuthenticator();
  const response = await authenticator.create(await options.json<CreationOptions>());
  const save = () => my.save({ device: null, response }, cookieFrom(options));
  await save();

  const res = await save();

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual(NOT_CREATED);
  expect(await my.list()).toHaveLength(1);
});

test("no se crea con las opciones que pidió otra persona", async () => {
  const beto = passkeysOf(await signedInClient("beto"));
  const options = await beto.askOptions();
  const authenticator = await createAuthenticator();
  const response = await authenticator.create(await options.json<CreationOptions>());

  const res = await my.save({ device: null, response }, cookieFrom(options));

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual(NOT_CREATED);
  expect([await my.list(), await beto.list()]).toEqual([[], []]);
});

test("una credencial que ya existe no se crea, y se contesta igual sea de quien sea", async () => {
  const beto = passkeysOf(await signedInClient("beto"));
  const hers = await my.add();
  const his = await beto.add();

  const answers = [await my.create(hers.authenticator), await my.create(his.authenticator)];

  const exists = {
    error: { code: "passkey_already_exists", message: "Esa passkey ya existe. Crea una nueva." },
  };
  expect(answers.map(({ status }) => status)).toEqual([409, 409]);
  expect(await Promise.all(answers.map((res) => res.json()))).toEqual([exists, exists]);
  expect([await my.list(), await beto.list()]).toEqual([[hers.passkey], [his.passkey]]);
});

test("la base no guarda un dispositivo que no está en la lista", async () => {
  await my.add();

  const update = env.DB.prepare("UPDATE passkey SET device = 'Tostador'").run();

  await expect(update).rejects.toThrow("CHECK constraint failed: passkey_device");
});

test("una respuesta que no es de WebAuthn no es válida", async () => {
  const res = await ana.call("POST", "/passkeys", { device: null, response: {} });

  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe("invalid_request");
});

test("después de 24 horas de haber entrado pide volver a entrar", async () => {
  const authenticator = await createAuthenticator();
  const options = await my.askOptions();
  const response = await authenticator.create(await options.json<CreationOptions>());
  await signedInAgo(24 * HOUR);

  const asking = await my.askOptions();
  const saving = await my.save({ device: null, response }, cookieFrom(options));

  expect([asking.status, saving.status]).toEqual([403, 403]);
  expect([await asking.json(), await saving.json()]).toEqual([NOT_FRESH, NOT_FRESH]);
  expect(await my.list()).toEqual([]);
});

test("a las 23 horas de haber entrado todavía se puede", async () => {
  await signedInAgo(23 * HOUR);

  const res = await my.create(await createAuthenticator());

  expect(res.status).toBe(204);
});

test("no se piden opciones sin parar desde la misma IP", async () => {
  for (let n = 1; n <= 5; n++) await my.askOptions();

  const res = await my.askOptions();

  expect(res.status).toBe(429);
  expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
});
