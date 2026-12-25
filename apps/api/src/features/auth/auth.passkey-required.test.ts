import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { silenceLog } from "../../test/silence-log.ts";
import { passkeysOf, signInWith } from "../passkeys/test/passkeys.ts";
import { changePassword, cookieFrom, getSession, signIn, USER } from "./test/auth.ts";

const ANA = { email: "ana@example.com" };
const WRONG = { password: "otra-clave-cualquiera" };
const NEW_PASSWORD = "otra-clave-de-prueba";

let ana: TestClient;
let my: ReturnType<typeof passkeysOf>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = passkeysOf(ana);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const countSessions = () => env.DB.prepare("SELECT COUNT(*) AS n FROM session").first<number>("n");

/** Todo lo que ve quien intentó entrar. */
const answerOf = async (res: Response) => ({
  status: res.status,
  headers: Object.fromEntries(res.headers),
  body: await res.text(),
});

test("sin passkeys, la contraseña abre la app; con la primera, ya no", async () => {
  const before = await signIn(ANA);
  await my.add();

  const after = await signIn(ANA);

  expect([before.status, after.status]).toEqual([204, 403]);
});

test("con una passkey, la contraseña correcta dice con qué entrar y no abre sesión", async () => {
  await my.add();
  const before = await countSessions();

  const res = await signIn(ANA);

  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({
    error: {
      code: "passkey_required",
      message: "Tu cuenta entra con passkey. Usa el botón de arriba.",
    },
  });
  expect(res.headers.getSetCookie()).toEqual([]);
  expect(await countSessions()).toBe(before);
});

test("con la contraseña equivocada no se sabe si la cuenta tiene passkeys", async () => {
  silenceLog();
  const without = await answerOf(await signIn({ ...ANA, ...WRONG }));
  await my.add();

  const withOne = await answerOf(await signIn({ ...ANA, ...WRONG }));

  expect(withOne).toEqual(without);
  expect(withOne.status).toBe(401);
  expect(withOne.body).toContain("invalid_credentials");
});

test("las passkeys de una persona no cambian cómo entra otra", async () => {
  await signedInClient("beto");
  await my.add();

  const res = await signIn({ email: "beto@example.com" });

  expect(res.status).toBe(204);
});

test("la sesión que ya estaba abierta sigue abierta", async () => {
  const other = await ana.openSession();
  await my.add();

  const statuses = [await getSession(ana.cookie), await getSession(other.cookie)].map(
    ({ status }) => status,
  );

  expect(statuses).toEqual([200, 200]);
});

describe("cambiar la contraseña con una passkey", () => {
  const CHANGE = { currentPassword: USER.password, newPassword: NEW_PASSWORD };

  test("deja abierta la sesión, y la nueva tampoco abre la app sola", async () => {
    await my.add();

    const res = await changePassword(CHANGE, ana.cookie);
    const current = await getSession(cookieFrom(res));
    const withNew = await signIn({ ...ANA, password: NEW_PASSWORD });

    expect([res.status, current.status, withNew.status]).toEqual([204, 200, 403]);
  });

  test("la passkey sigue entrando", async () => {
    const { authenticator } = await my.add();
    await changePassword(CHANGE, ana.cookie);

    const res = await signInWith(authenticator);

    expect(res.status).toBe(204);
  });
});

describe("los límites de intentos siguen contando", () => {
  test("la IP que insiste con la contraseña correcta queda bloqueada", async () => {
    await my.add();
    const statuses: number[] = [];

    for (let n = 1; n <= 6; n++) statuses.push((await signIn(ANA)).status);

    expect(statuses).toEqual([403, 403, 403, 403, 403, 429]);
  });

  test("30 desde varias IP bloquean la contraseña de la cuenta, y la passkey sigue entrando", async () => {
    const { authenticator } = await my.add();
    // Pone en cero los de antes, que son los de abrir la sesión de la prueba.
    await env.DB.prepare("DELETE FROM rate_limit").run();
    const statuses = new Set<number>();
    for (let n = 1; n <= 30; n++) {
      statuses.add((await signIn(ANA, { ip: `198.51.100.${n}` })).status);
    }

    const blocked = await signIn(ANA, { ip: "203.0.113.9" });
    const entered = await signInWith(authenticator, "203.0.113.9");

    expect([...statuses]).toEqual([403]);
    expect([blocked.status, entered.status]).toEqual([429, 204]);
  });
});
