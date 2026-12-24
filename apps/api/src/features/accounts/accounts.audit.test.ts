import { buildNewCard, buildNewAccount, uniqueId } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createAccounts } from "./test/accounts.ts";

const NEW_ACCOUNT = buildNewAccount({
  id: uniqueId(),
  name: "Débito",
  kind: "checking",
  openingCents: 100_000,
  openingDate: "2026-01-01",
  earnsYield: false,
  sortOrder: 2,
});
/** Cómo guarda la bitácora esa cuenta. */
const SAVED = {
  name: "Débito",
  kind: "checking",
  openingCents: 100_000,
  openingDate: "2026-01-01",
  earnsYield: false,
  sortOrder: 2,
  statementDay: null,
  archived: false,
};

let ana: TestClient;
let my: ReturnType<typeof createAccounts>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = createAccounts(ana);
});

/** Crea la cuenta y devuelve su id. */
const created = async () => (await my.create(NEW_ACCOUNT)).body.id;

test("crear una cuenta deja cómo quedó", async () => {
  const { result, added } = await auditedBy(ana, () => my.create(NEW_ACCOUNT));

  expect(added).toEqual([
    { who: "person", what: "account.create", id: result.body.id, before: null, after: SAVED },
  ]);
});

test("cambiarla deja una sola fila, aunque también renombre sus movimientos", async () => {
  const id = await created();

  const { added } = await auditedBy(ana, () =>
    my.edit(id, { name: "Nómina", openingCents: 90_000 }),
  );

  expect(added).toEqual([
    {
      who: "person",
      what: "account.edit",
      id,
      before: SAVED,
      after: { ...SAVED, name: "Nómina", openingCents: 90_000 },
    },
  ]);
});

test("cambiar solo el día de corte también se registra", async () => {
  const { body } = await my.create(buildNewCard({ statementDay: undefined }));

  const { added } = await auditedBy(ana, () => my.edit(body.id, { statementDay: 15 }));

  expect(added).toMatchObject([
    { what: "account.edit", before: { statementDay: null }, after: { statementDay: 15 } },
  ]);
});

test("archivarla y restaurarla dejan una fila cada una", async () => {
  const id = await created();

  const { added } = await auditedBy(ana, async () => {
    await my.archive(id);
    await my.restore(id);
  });

  const archived = { ...SAVED, archived: true };
  expect(added).toEqual([
    { who: "person", what: "account.archive", id, before: SAVED, after: archived },
    { who: "person", what: "account.restore", id, before: archived, after: SAVED },
  ]);
});

describe("lo que no cambia nada no deja fila", () => {
  test.each<[string, number, (id: string) => Promise<{ status: number }>]>([
    ["repetir el alta", 200, () => my.create(NEW_ACCOUNT)],
    ["guardar lo que ya tenía", 200, (id) => my.edit(id, { name: "Débito" })],
    ["restaurar una que no está archivada", 200, (id) => my.restore(id)],
    ["un cambio que se rechaza", 422, (id) => my.edit(id, { statementDay: 15 })],
    ["cambiar una que no existe", 404, () => my.edit(uniqueId(), { name: "Otra" })],
  ])("%s", async (_case, status, action) => {
    const id = await created();

    const { result, added } = await auditedBy(ana, () => action(id));

    expect(result.status).toBe(status);
    expect(added).toEqual([]);
  });

  test("un nombre que ya es de otra", async () => {
    const id = await created();
    await my.create(buildNewAccount({ name: "Efectivo" }));

    const { result, added } = await auditedBy(ana, () => my.edit(id, { name: "Efectivo" }));

    expect(result.status).toBe(409);
    expect(added).toEqual([]);
  });

  test("archivar una ya archivada", async () => {
    const id = await created();
    await my.archive(id);

    const { result, added } = await auditedBy(ana, () => my.archive(id));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });
});
