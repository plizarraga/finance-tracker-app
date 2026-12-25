import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signIn } from "../src/features/auth/test/auth.ts";
import { passkeysOf, signInWith } from "../src/features/passkeys/test/passkeys.ts";
import { signedInClient, type TestClient } from "../src/test/client.ts";
import { runSql } from "../src/test/run-sql.ts";
import { silenceLog } from "../src/test/silence-log.ts";
import { buildResetPasskeysSql, findOwner, type Owner, OWNERS_SQL } from "./passkeys-sql.ts";

let ana: TestClient;
let beto: TestClient;
beforeEach(async () => {
  ana = await signedInClient("ana");
  beto = await signedInClient("beto");
});
afterEach(() => {
  vi.restoreAllMocks();
});

const owners = async () => (await env.DB.prepare(OWNERS_SQL).all<Owner>()).results;

test("encuentra a la persona por su correo, con cuántas passkeys tiene", async () => {
  await passkeysOf(ana).add();
  await passkeysOf(ana).add();

  const found = findOwner(await owners(), " Ana@Example.com ");

  expect(found).toEqual({ id: ana.userId, email: "ana@example.com", passkeys: 2 });
});

test("quien no tiene passkeys sale con cero, y un correo que no existe no sale", async () => {
  const all = await owners();

  expect(findOwner(all, "beto@example.com")?.passkeys).toBe(0);
  expect(findOwner(all, "nadie@example.com")).toBeUndefined();
});

test("al borrarlas, la contraseña vuelve a abrir la app y las passkeys ya no", async () => {
  silenceLog();
  const { authenticator } = await passkeysOf(ana).add();
  const before = await signIn({ email: "ana@example.com" });

  await runSql(buildResetPasskeysSql(ana.userId));

  const withPassword = await signIn({ email: "ana@example.com" });
  const withPasskey = await signInWith(authenticator);
  expect([before.status, withPassword.status, withPasskey.status]).toEqual([403, 204, 401]);
});

test("las de otra persona se quedan", async () => {
  await passkeysOf(ana).add();
  await passkeysOf(beto).add();

  await runSql(buildResetPasskeysSql(ana.userId));

  expect(await passkeysOf(ana).list()).toEqual([]);
  expect(await passkeysOf(beto).list()).toHaveLength(1);
});
