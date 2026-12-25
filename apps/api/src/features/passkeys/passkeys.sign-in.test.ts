import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { cookieFrom, getSession, send } from "../auth/test/auth.ts";
import { createAuthenticator } from "./test/authenticator.ts";
import { askSignInOptions, passkeysOf, type RequestOptions, signInWith } from "./test/passkeys.ts";

let ana: TestClient;
let my: ReturnType<typeof passkeysOf>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = passkeysOf(ana);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** El plugin escribe en la consola por qué no la aceptó. */
const silenceLog = () => vi.spyOn(console, "error").mockImplementation(() => {});

const REJECTED = {
  error: { code: "passkey_rejected", message: "No se usó la passkey. Vuelve a intentar." },
};

test("con una passkey se entra a la cuenta de su dueña, sin escribir el correo", async () => {
  const { authenticator } = await my.add();

  const res = await signInWith(authenticator);

  expect(res.status).toBe(204);
  const session = await getSession(cookieFrom(res));
  expect(await session.json()).toEqual({ user: { name: "ana", email: "ana@example.com" } });
});

test("el token de la sesión solo va en la cookie, que no lee el navegador", async () => {
  const { authenticator } = await my.add();

  const res = await signInWith(authenticator);

  expect(await res.text()).toBe("");
  expect(res.headers.get("cache-control")).toBe("no-store");
  const sessionCookie = res.headers.getSetCookie().find((c) => c.includes("session_token="));
  expect(sessionCookie).toContain("HttpOnly");
});

test("al entrar se exige comprobar quién es, sin decir qué passkeys hay", async () => {
  await my.add();

  const options = await (await askSignInOptions()).json<RequestOptions>();

  expect(options).toMatchObject({ rpId: "app.test", userVerification: "required" });
  expect(options).not.toHaveProperty("allowCredentials");
});

test("una passkey que se usa sin comprobar quién es no abre la sesión", async () => {
  silenceLog();
  const authenticator = await createAuthenticator();
  await my.create(authenticator);

  const res = await signInWith({
    use: (options) => authenticator.use(options, { verifies: false }),
  });

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual(REJECTED);
  expect(res.headers.getSetCookie().join()).not.toContain("session_token=");
});

test("una que se eliminó ya no abre la sesión", async () => {
  const { passkey, authenticator } = await my.add();
  await my.add();
  await my.remove(passkey.id);

  const res = await signInWith(authenticator);

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual(REJECTED);
});

test("la firma de otra llave no abre la sesión", async () => {
  silenceLog();
  const { authenticator } = await my.add();
  const forger = await createAuthenticator();

  const res = await signInWith({
    use: async (options) => ({ ...(await authenticator.use(options)), ...(await forged(options)) }),
  });
  async function forged(options: { challenge: string }) {
    return { response: (await forger.use(options)).response };
  }

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual(REJECTED);
});

test("la respuesta del navegador sirve una sola vez", async () => {
  const { authenticator } = await my.add();
  const options = await askSignInOptions();
  const response = await authenticator.use(await options.json<RequestOptions>());
  const enter = () => send("POST", "/auth/passkey", { response }, { cookie: cookieFrom(options) });
  await enter();

  const res = await enter();

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual(REJECTED);
});

test("desde otro sitio no se puede entrar", async () => {
  const res = await send("POST", "/auth/passkey/options", undefined, {
    origin: "http://otra-app.test",
  });

  expect(res.status).toBe(403);
});

test("una respuesta que no es de WebAuthn no es válida", async () => {
  const res = await send("POST", "/auth/passkey", { response: { id: "x" } });

  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
});

test("la IP que falla cinco veces queda bloqueada, y otra puede entrar", async () => {
  silenceLog();
  const { authenticator } = await my.add();
  const unknown = await createAuthenticator();
  const response = await unknown.use({ challenge: "inventado" });
  const guess = () => send("POST", "/auth/passkey", { response }, { ip: "198.51.100.1" });
  const statuses: number[] = [];
  for (let n = 1; n <= 6; n++) statuses.push((await guess()).status);

  const owner = await signInWith(authenticator, "203.0.113.9");

  expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  expect(owner.status).toBe(204);
});

test("pedir opciones para entrar también tiene límite por IP", async () => {
  for (let n = 1; n <= 5; n++) await askSignInOptions("198.51.100.1");

  const res = await askSignInOptions("198.51.100.1");

  expect(res.status).toBe(429);
  expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
});

test("la contraseña sigue abriendo la app aunque haya passkeys", async () => {
  await my.add();

  await expect(ana.openSession()).resolves.toBeTruthy();
});

test("si no se acepta, el registro dice solo el nombre y el mensaje del error", async () => {
  const log = silenceLog();
  const { authenticator } = await my.add();

  await signInWith({ use: (options) => authenticator.use(options, { verifies: false }) });

  expect(log.mock.calls).toEqual([
    [
      expect.stringContaining("Failed to verify authentication"),
      {
        name: "Error",
        message: "User verification required, but user could not be verified",
      },
    ],
  ]);
});
