import { type Account, accountSchema } from "contract";
import { type AccountBody, buildNewAccount } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createAccounts } from "./test/accounts.ts";

const CASH = {
  name: "Efectivo",
  kind: "cash",
  openingCents: 50_000,
  openingDate: "2026-01-01",
} satisfies AccountBody;

let ana: TestClient;
beforeEach(async () => {
  ana = await signedInClient("ana");
});

const create = (change: Partial<AccountBody> = {}, client = ana) =>
  createAccounts(client).create(buildNewAccount({ ...CASH, ...change }));
const list = (client = ana) => createAccounts(client).list();

describe("cuentas", () => {
  test("crea una cuenta y la lista con su saldo de apertura", async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(accountSchema.parse(res.body)).toEqual({
      ...CASH,
      id: res.body.id,
      earnsYield: false,
      sortOrder: 0,
      archived: false,
      balanceCents: 50_000,
      statementDay: null,
      lastReconciledDate: null,
    });
    expect(await list()).toEqual([res.body]);
  });

  test("las lista en el orden elegido y luego por nombre", async () => {
    await create({ name: "Zeta", sortOrder: 1 });
    await create({ name: "Beta", sortOrder: 2 });
    await create({ name: "Alfa", sortOrder: 2 });
    expect((await list()).map((a) => a.name)).toEqual(["Zeta", "Alfa", "Beta"]);
  });

  test("repetir el alta con el mismo id no la duplica; con otro contenido responde 409", async () => {
    const id = crypto.randomUUID();
    const first = await create({ id });
    const again = await create({ id });
    expect(again).toEqual({ status: 200, body: first.body });
    const other = await create({ id, openingCents: 1 });
    expect(other).toMatchObject({ status: 409, body: { error: { code: "id_already_used" } } });
    expect(await list()).toEqual([first.body]);
  });

  test("no repite nombre, ni al crear ni al renombrar", async () => {
    await create();
    const debit = await create({ name: "Débito" });
    const taken = { status: 409, body: { error: { code: "account_name_taken" } } };
    expect(await create()).toMatchObject(taken);
    expect(
      await ana.call("PATCH", `/accounts/${debit.body.id}`, { name: "Efectivo" }),
    ).toMatchObject(taken);
    expect((await list()).map((a) => a.name)).toEqual(["Débito", "Efectivo"]);
  });

  test("edita solo lo que se manda", async () => {
    const { body } = await create({ earnsYield: true });
    const path = `/accounts/${body.id}`;
    const edited = await ana.call("PATCH", path, { name: "Cartera", openingCents: -100 });
    expect(edited).toEqual({
      status: 200,
      body: { ...body, name: "Cartera", openingCents: -100, balanceCents: -100 },
    });
    expect((await ana.call<Account>("PATCH", path, { earnsYield: false })).body.earnsYield).toBe(
      false,
    );
  });

  test("archiva y restaura, y repetirlo no es error", async () => {
    const { body } = await create();
    for (const [action, archived] of [
      ["archive", true],
      ["archive", true],
      ["restore", false],
      ["restore", false],
    ] as const) {
      const res = await ana.call("POST", `/accounts/${body.id}/${action}`);
      expect(res).toEqual({ status: 200, body: { ...body, archived } });
    }
  });

  test.each([
    { name: " " },
    { kind: "otra" } as unknown as Partial<AccountBody>,
    { openingCents: 1.5 },
    { openingDate: "2026-02-30" },
    { extra: 1 } as unknown as Partial<AccountBody>,
  ])("rechaza %o", async (change) => {
    expect((await create(change)).status).toBe(400);
  });

  test("otra persona no la ve ni la cambia, y puede usar el mismo nombre y el mismo id", async () => {
    const { body } = await create();
    const beto = await signedInClient("beto");
    expect(await list(beto)).toEqual([]);
    for (const [method, action] of [
      ["PATCH", ""],
      ["POST", "/archive"],
      ["POST", "/restore"],
    ] as const) {
      const res = await beto.call(method, `/accounts/${body.id}${action}`, { name: "Robada" });
      expect(res).toMatchObject({ status: 404, body: { error: { code: "account_not_found" } } });
    }
    const own = await create({ id: body.id, openingCents: 7 }, beto);
    expect(own.status).toBe(201);
    expect(await list()).toEqual([body]);
  });

  test("la URL acepta el id en mayúsculas", async () => {
    const id = "ABCDEF11-1111-4111-8111-111111111111";
    const { body } = await create({ id });
    const path = `/accounts/${id}`;
    expect(await ana.call("PATCH", path, { name: "Otra" })).toEqual({
      status: 200,
      body: { ...body, name: "Otra" },
    });
    expect((await ana.call("POST", `${path}/archive`)).status).toBe(200);
    expect((await ana.call("POST", `${path}/restore`)).status).toBe(200);
  });

  test("un id que no es UUID responde 404", async () => {
    for (const [method, action] of [
      ["PATCH", ""],
      ["POST", "/archive"],
      ["POST", "/restore"],
    ] as const) {
      const res = await ana.call(method, `/accounts/no-es-uuid${action}`, { name: "Otra" });
      expect(res).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    }
  });
});
