import { type Category, categorySchema } from "contract";
import { buildNewCategory, type CategoryBody } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createCategories } from "./test/categories.ts";

const FOOD = { name: "Comida", kind: "expense" } satisfies CategoryBody;

let ana: TestClient;
beforeEach(async () => {
  ana = await signedInClient("ana");
});

const create = (change: Partial<CategoryBody> = {}, client = ana) =>
  createCategories(client).create(buildNewCategory({ ...FOOD, ...change }));
const list = (client = ana) => createCategories(client).list();

describe("categorías", () => {
  test("crea, lista por nombre y edita", async () => {
    const food = await create();
    expect(food.status).toBe(201);
    expect(categorySchema.parse(food.body)).toEqual({
      ...FOOD,
      id: food.body.id,
      essential: false,
      archived: false,
    });
    await create({ name: "Agua" });
    expect((await list()).map((c) => c.name)).toEqual(["Agua", "Comida"]);
    const edited = await ana.call("PATCH", `/categories/${food.body.id}`, { essential: true });
    expect(edited).toEqual({ status: 200, body: { ...food.body, essential: true } });
  });

  test("el nombre es único dentro de su tipo", async () => {
    await create({ name: "Otros" });
    const income = await create({ name: "Otros", kind: "income" });
    expect(income.status).toBe(201);
    const taken = { status: 409, body: { error: { code: "category_name_taken" } } };
    expect(await create({ name: "Otros" })).toMatchObject(taken);
    const { body } = await create();
    expect(await ana.call("PATCH", `/categories/${body.id}`, { name: "Otros" })).toMatchObject(
      taken,
    );
  });

  test("repetir el alta con el mismo id no la duplica; con otro contenido responde 409", async () => {
    const id = crypto.randomUUID();
    const first = await create({ id });
    expect(await create({ id })).toEqual({ status: 200, body: first.body });
    expect(await create({ id, essential: true })).toMatchObject({
      status: 409,
      body: { error: { code: "id_already_used" } },
    });
  });

  test("no deja cambiar el tipo", async () => {
    const { body } = await create();
    expect((await ana.call("PATCH", `/categories/${body.id}`, { kind: "income" })).status).toBe(
      400,
    );
  });

  test("archiva y restaura", async () => {
    const { body } = await create();
    const path = `/categories/${body.id}`;
    expect((await ana.call<Category>("POST", `${path}/archive`)).body.archived).toBe(true);
    expect((await ana.call<Category>("POST", `${path}/restore`)).body.archived).toBe(false);
  });

  test("otra persona no la ve ni la cambia", async () => {
    const { body } = await create();
    const beto = await signedInClient("beto");
    expect(await list(beto)).toEqual([]);
    for (const [method, action] of [
      ["PATCH", ""],
      ["POST", "/archive"],
      ["POST", "/restore"],
    ] as const) {
      const res = await beto.call(method, `/categories/${body.id}${action}`, { name: "Robada" });
      expect(res).toMatchObject({ status: 404, body: { error: { code: "category_not_found" } } });
    }
    expect(await list()).toEqual([body]);
  });

  test("la URL acepta el id en mayúsculas", async () => {
    const id = "ABCDEF11-1111-4111-8111-111111111111";
    const { body } = await create({ id });
    const path = `/categories/${id}`;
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
      const res = await ana.call(method, `/categories/no-es-uuid${action}`, { name: "Otra" });
      expect(res).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    }
  });
});
