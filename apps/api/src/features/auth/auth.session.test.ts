import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import {
  changePassword,
  cookieFrom,
  createUser,
  getSession,
  openSession,
  send,
  signIn,
  signOut,
  USER,
} from "./test/auth.ts";

const DAY = 24 * 60 * 60 * 1000;

beforeEach(createUser);

test.each([
  ["GET", "/session"],
  ["GET", "/cualquier-cosa"],
  ["GET", "/profile/photo"],
  ["PUT", "/profile/photo"],
  ["DELETE", "/profile/photo"],
  ["POST", "/auth/sign-out"],
  ["POST", "/auth/change-password"],
  ["POST", "/auth/sign-up/email"],
  ["GET", "/auth/get-session"],
  ["GET", "/passkeys"],
  ["POST", "/passkeys/options"],
  ["POST", "/passkeys"],
  ["DELETE", "/passkeys/00000000-0000-4000-8000-000000000001"],
])("sin sesión, %s %s responde 401 con la forma única de error", async (method, path) => {
  const res = await send(method, path);

  expect(res.status).toBe(401);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({
    error: { code: "unauthorized", message: "Inicia sesión para continuar." },
  });
});

test("cerrar sesión la invalida en el servidor", async () => {
  const cookie = await openSession();

  const res = await signOut({ cookie });
  const session = await getSession(cookie);

  expect(res.status).toBe(204);
  expect(session.status).toBe(401);
});

test("el registro está cerrado, también con sesión", async () => {
  const cookie = await openSession();
  const body = { email: "otra@example.com", name: "Otra", password: "una-clave-de-prueba" };

  const res = await send("POST", "/auth/sign-up/email", body, { cookie });

  expect(res.status).toBe(404);
});

test.each([
  ["GET", "/auth/passkey/list-user-passkeys"],
  ["POST", "/auth/passkey/delete-passkey"],
  ["POST", "/auth/passkey/update-passkey"],
  ["GET", "/auth/passkey/generate-register-options"],
])("la ruta %s %s del plugin no se expone, ni con sesión", async (method, path) => {
  const cookie = await openSession();

  const res = await send(method, path, undefined, { cookie });

  expect(res.status).toBe(404);
});

describe("vencimiento", () => {
  /** Hace como si a la sesión le quedara ese tiempo. */
  const expireIn = (ms: number) =>
    env.DB.prepare("UPDATE session SET expires_at = ?")
      .bind(Date.now() + ms)
      .run();
  const expiresAt = () =>
    env.DB.prepare("SELECT expires_at FROM session").first<number>("expires_at");

  test("usarla la renueva por otros 90 días", async () => {
    const cookie = await openSession();
    await expireIn(80 * DAY);

    const res = await getSession(cookie);

    expect(res.headers.getSetCookie().join()).toContain("Max-Age=7776000");
    expect(await expiresAt()).toBeGreaterThan(Date.now() + 89 * DAY);
  });

  test("una vencida ya no sirve", async () => {
    const cookie = await openSession();
    await expireIn(-1000);

    const res = await getSession(cookie);

    expect(res.status).toBe(401);
  });
});

describe("cambiar la contraseña", () => {
  const CHANGE = { currentPassword: USER.password, newPassword: "otra-clave-de-prueba" };

  test("deja abierta la sesión actual y cierra las demás", async () => {
    const other = await openSession();
    const cookie = await openSession();

    const res = await changePassword(CHANGE, cookie);
    const current = await getSession(cookieFrom(res));
    const closed = await getSession(other);

    expect(res.status).toBe(204);
    expect(current.status).toBe(200);
    expect(closed.status).toBe(401);
  });

  test("después solo se entra con la nueva", async () => {
    await changePassword(CHANGE, await openSession());

    const withOld = await signIn({ password: CHANGE.currentPassword });
    const withNew = await signIn({ password: CHANGE.newPassword });

    expect(withOld.status).toBe(401);
    expect(withNew.status).toBe(204);
  });

  test("no la cambia si la actual está mal", async () => {
    const cookie = await openSession();

    const res = await changePassword({ ...CHANGE, currentPassword: "equivocada" }, cookie);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_password" } });
    expect((await signIn({ password: CHANGE.currentPassword })).status).toBe(204);
  });

  test("no la cambia si la nueva es corta", async () => {
    const cookie = await openSession();

    const res = await changePassword({ ...CHANGE, newPassword: "corta" }, cookie);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect((await signIn({ password: CHANGE.currentPassword })).status).toBe(204);
  });
});
