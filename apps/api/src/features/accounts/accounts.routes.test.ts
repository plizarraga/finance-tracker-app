import { type Account, accountSchema } from "contract";
import { type AccountBody, buildNewAccount } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createAccounts } from "./test/accounts.ts";

const ID = "11111111-1111-4111-8111-111111111111";

type Accounts = ReturnType<typeof createAccounts>;
let accounts: Accounts;
beforeEach(async () => {
  accounts = createAccounts(await signedInClient("ana"));
});

test("al crear una cuenta la devuelve completa, con su saldo de apertura, y la lista", async () => {
  const account = buildNewAccount({ name: "Efectivo", openingCents: 50_000 });

  const { status, body } = await accounts.create(account);

  expect(status).toBe(201);
  expect(accountSchema.parse(body)).toEqual({
    ...account,
    id: body.id,
    earnsYield: false,
    sortOrder: 0,
    archived: false,
    balanceCents: 50_000,
    statementDay: null,
    lastReconciledDate: null,
    paymentDueDate: null,
  });
  expect(await accounts.list()).toEqual([{ ...body, card: null }]);
});

test("las cuentas se listan en el orden elegido y luego por nombre", async () => {
  await accounts.create(buildNewAccount({ name: "Zeta", sortOrder: 1 }));
  await accounts.create(buildNewAccount({ name: "Beta", sortOrder: 2 }));
  await accounts.create(buildNewAccount({ name: "Alfa", sortOrder: 2 }));

  const list = await accounts.list();

  expect(list.map(({ name }) => name)).toEqual(["Zeta", "Alfa", "Beta"]);
});

describe("repetir el alta con el mismo id", () => {
  test("no la duplica", async () => {
    const account = buildNewAccount({ id: ID });
    const first = await accounts.create(account);

    const again = await accounts.create(account);

    expect(again).toEqual({ status: 200, body: first.body });
    expect(await accounts.list()).toEqual([{ ...first.body, card: null }]);
  });

  test("con otro contenido responde 409 y no la cambia", async () => {
    const account = buildNewAccount({ id: ID });
    const first = await accounts.create(account);

    const res = await accounts.create({ ...account, openingCents: 1 });

    expect(res).toMatchObject(failsWith(409, "id_already_used"));
    expect(await accounts.list()).toEqual([{ ...first.body, card: null }]);
  });
});

describe("una cuenta no repite nombre", () => {
  const TAKEN = failsWith(409, "account_name_taken");
  beforeEach(async () => {
    await accounts.create(buildNewAccount({ name: "Efectivo" }));
  });

  test("al crear", async () => {
    const res = await accounts.create(buildNewAccount({ name: "Efectivo" }));

    expect(res).toMatchObject(TAKEN);
    expect(await accounts.list()).toHaveLength(1);
  });

  test("al renombrar", async () => {
    const { body } = await accounts.create(buildNewAccount({ name: "Débito" }));

    const res = await accounts.edit(body.id, { name: "Efectivo" });

    expect(res).toMatchObject(TAKEN);
    expect(await accounts.list()).toMatchObject([{ name: "Débito" }, { name: "Efectivo" }]);
  });
});

describe("editar una cuenta cambia solo lo que se manda", () => {
  test("el nombre y la apertura, que mueve el saldo", async () => {
    const { body } = await accounts.create(buildNewAccount({ earnsYield: true }));
    const change = { name: "Cartera", openingCents: -100 };

    const edited = await accounts.edit(body.id, change);

    expect(edited).toEqual({ status: 200, body: { ...body, ...change, balanceCents: -100 } });
  });

  test("que ya no da rendimientos", async () => {
    const { body } = await accounts.create(buildNewAccount({ earnsYield: true }));

    const edited = await accounts.edit(body.id, { earnsYield: false });

    expect(edited).toEqual({ status: 200, body: { ...body, earnsYield: false } });
  });
});

test("archivar una cuenta dos veces no es error", async () => {
  const { body } = await accounts.create(buildNewAccount());

  const first = await accounts.archive(body.id);
  const second = await accounts.archive(body.id);

  expect(first).toEqual({ status: 200, body: { ...body, archived: true } });
  expect(second).toEqual(first);
});

test("restaurar una cuenta dos veces no es error", async () => {
  const { body } = await accounts.create(buildNewAccount());
  const archived = await accounts.archive(body.id);

  const first = await accounts.restore(body.id);
  const second = await accounts.restore(body.id);

  expect(archived.body.archived).toBe(true);
  expect(first).toEqual({ status: 200, body: { ...body, archived: false } });
  expect(second).toEqual(first);
});

test.each<[string, Partial<AccountBody>]>([
  ["sin nombre", { name: " " }],
  ["de un tipo que no existe", { kind: "otra" } as unknown as Partial<AccountBody>],
  ["con centavos con decimales", { openingCents: 1.5 }],
  ["con una fecha que no existe", { openingDate: "2026-02-30" }],
  ["con un campo de más", { extra: 1 } as unknown as Partial<AccountBody>],
])("no crea una cuenta %s", async (_, change) => {
  const res = await accounts.create(buildNewAccount(change));

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});

type Change = (their: Accounts, id: string) => ReturnType<Accounts["edit"]>;
const CHANGES: [string, Change, Partial<Account>][] = [
  ["editar", (their, id) => their.edit(id, { name: "Otra" }), { name: "Otra" }],
  ["archivar", (their, id) => their.archive(id), { archived: true }],
  ["restaurar", (their, id) => their.restore(id), { archived: false }],
];

describe("la cuenta de otra persona", () => {
  let beto: Accounts;
  beforeEach(async () => {
    beto = createAccounts(await signedInClient("beto"));
  });

  test("no se ve", async () => {
    const { status } = await accounts.create(buildNewAccount());

    const list = await beto.list();

    expect(status).toBe(201);
    expect(list).toEqual([]);
  });

  test.each(CHANGES)("no se puede %s", async (_, change) => {
    const { body } = await accounts.create(buildNewAccount());

    const res = await change(beto, body.id);

    expect(res).toMatchObject(failsWith(404, "account_not_found"));
    expect(await accounts.list()).toEqual([{ ...body, card: null }]);
  });

  test("no estorba para usar el mismo nombre y el mismo id", async () => {
    const account = buildNewAccount({ id: ID });
    const { body } = await accounts.create(account);

    const { status } = await beto.create({ ...account, openingCents: 7 });

    expect(status).toBe(201);
    expect(await accounts.list()).toEqual([{ ...body, card: null }]);
  });
});

describe("id en la URL", () => {
  test.each(CHANGES)("acepta mayúsculas al %s", async (_, change, expected) => {
    const id = "ABCDEF11-1111-4111-8111-111111111111";
    const { body } = await accounts.create(buildNewAccount({ id }));

    const res = await change(accounts, id);

    expect(res).toEqual({ status: 200, body: { ...body, ...expected } });
  });

  test.each(CHANGES)("si no es UUID responde 404 al %s", async (_, change) => {
    const res = await change(accounts, "no-es-uuid");

    expect(res).toMatchObject(failsWith(404, "not_found"));
  });
});
