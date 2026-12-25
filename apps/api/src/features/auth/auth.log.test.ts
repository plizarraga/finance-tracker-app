import { env } from "cloudflare:workers";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { silenceLog } from "../../test/silence-log.ts";
import { createAuthenticator } from "../passkeys/test/authenticator.ts";
import { signInWith } from "../passkeys/test/passkeys.ts";
import { createUser, getSession, openSession, send } from "./test/auth.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Hace que falle toda consulta a esa tabla. */
const breakTable = (name: string) =>
  env.DB.prepare(`ALTER TABLE ${name} RENAME TO ${name}_rota`).run();

test.each([
  ["el error", "ana@example.com"],
  // Si el mensaje dice «table», Better Auth lo registra como texto en vez de pasar el error.
  ["solo su mensaje", "table@example.com"],
])(
  "si falla la consulta del correo y Better Auth registra %s, el correo no sale",
  async (_case, email) => {
    const log = silenceLog();
    await breakTable("user");

    const res = await send("POST", "/auth/sign-in/email", {
      email,
      password: "contraseña-inventada",
    });

    const logged = JSON.stringify(log.mock.calls);
    expect(res.status).toBe(500);
    expect(logged).toContain("Failed query");
    expect(logged).not.toContain(email);
  },
);

test("si falla la consulta de una passkey, se registra la causa sin el id de la credencial", async () => {
  const log = silenceLog();
  await breakTable("passkey");
  const authenticator = await createAuthenticator();

  const res = await signInWith(authenticator);

  const logged = JSON.stringify(log.mock.calls);
  expect(res.status).toBe(500);
  expect(logged).toContain("no such table: passkey");
  expect(logged).not.toContain(authenticator.credentialId);
});

test("si falla la consulta de la sesión, se registra la causa sin su token", async () => {
  await createUser();
  const cookie = await openSession();
  const saved = await env.DB.prepare("SELECT token FROM session").first<{ token: string }>();
  const log = silenceLog();
  await breakTable("session");

  const res = await getSession(cookie);

  const logged = JSON.stringify(log.mock.calls);
  expect(res.status).toBe(500);
  expect(logged).toContain("no such table: session");
  expect(logged).not.toContain(saved?.token);
});
