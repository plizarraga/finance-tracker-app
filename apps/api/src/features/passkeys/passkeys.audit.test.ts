import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { silenceLog } from "../../test/silence-log.ts";
import { createAuthenticator, ONE_PASSWORD } from "./test/authenticator.ts";
import { passkeysOf, signInWith } from "./test/passkeys.ts";

let ana: TestClient;
let my: ReturnType<typeof passkeysOf>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = passkeysOf(ana);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const SAVED = { device: "Mac", aaguid: ONE_PASSWORD };
const addOne = () => my.add({ aaguid: ONE_PASSWORD }, "Mac");

test("crear una passkey deja cómo quedó", async () => {
  const { result, added } = await auditedBy(ana, addOne);

  expect(added).toEqual([
    { who: "person", what: "passkey.create", id: result.passkey.id, before: null, after: SAVED },
  ]);
});

test("eliminarla deja cómo era", async () => {
  const { passkey } = await addOne();
  await my.add();

  const { added } = await auditedBy(ana, () => my.remove(passkey.id));

  expect(added).toEqual([
    { who: "person", what: "passkey.delete", id: passkey.id, before: SAVED, after: null },
  ]);
});

test("ni la llave ni la credencial quedan en la bitácora", async () => {
  const { result, added } = await auditedBy(ana, addOne);

  const log = JSON.stringify(added);
  expect(log).not.toContain(result.authenticator.credentialId);
  expect(Object.keys(added[0]?.after ?? {})).toEqual(["device", "aaguid"]);
});

test.each([
  [
    "crear una que no se acepta",
    async () => my.create(await createAuthenticator({ verifiesPerson: false })),
  ],
  ["crear una que ya existe", async () => my.create((await my.add()).authenticator)],
  ["entrar con ella", async () => signInWith((await my.add()).authenticator)],
])("%s no deja más fila que la del alta", async (_what, action) => {
  silenceLog();

  const { added } = await auditedBy(ana, action);

  const created = (await my.list()).map(({ id }) => id);
  expect(added.map(({ what, id }) => [what, id])).toEqual(
    created.map((id) => ["passkey.create", id]),
  );
});

test("intentar eliminar la última, o repetirlo, no deja fila", async () => {
  const { passkey: first } = await my.add();
  const { passkey: last } = await my.add();
  await my.remove(first.id);

  const { added } = await auditedBy(ana, async () => {
    await my.remove(first.id);
    await my.remove(last.id);
  });

  expect(added).toEqual([]);
});
