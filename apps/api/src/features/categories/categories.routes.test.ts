import { type Category, categorySchema } from "contract";
import { buildNewCategory } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createCategories } from "./test/categories.ts";

const ID = "11111111-1111-4111-8111-111111111111";

let categories: ReturnType<typeof createCategories>;
beforeEach(async () => {
  categories = createCategories(await signedInClient("ana"));
});

test("al crear devuelve la categoría completa", async () => {
  const category = buildNewCategory({ name: "Comida", kind: "expense" });

  const { status, body } = await categories.create(category);

  expect(status).toBe(201);
  expect(categorySchema.parse(body)).toEqual({
    ...category,
    id: body.id,
    essential: false,
    archived: false,
  });
});

test("las lista por nombre", async () => {
  await categories.create(buildNewCategory({ name: "Comida" }));
  await categories.create(buildNewCategory({ name: "Agua" }));

  const list = await categories.list();

  expect(list).toMatchObject([{ name: "Agua" }, { name: "Comida" }]);
});

test("editar cambia solo lo que se manda", async () => {
  const { body } = await categories.create(buildNewCategory());

  const edited = await categories.edit(body.id, { essential: true });

  expect(edited).toEqual({ status: 200, body: { ...body, essential: true } });
});

describe("nombre único dentro de su tipo", () => {
  const TAKEN = failsWith(409, "category_name_taken");
  beforeEach(async () => {
    await categories.create(buildNewCategory({ name: "Otros", kind: "expense" }));
  });

  test("se puede repetir en el otro tipo", async () => {
    const income = buildNewCategory({ name: "Otros", kind: "income" });

    const { status } = await categories.create(income);

    expect(status).toBe(201);
  });

  test("no se crea otra igual", async () => {
    const again = buildNewCategory({ name: "Otros", kind: "expense" });

    const res = await categories.create(again);

    expect(res).toMatchObject(TAKEN);
  });

  test("no se renombra a uno que ya está", async () => {
    const { body } = await categories.create(buildNewCategory({ name: "Comida" }));

    const res = await categories.edit(body.id, { name: "Otros" });

    expect(res).toMatchObject(TAKEN);
  });
});

describe("repetir el alta con el mismo id", () => {
  test("no la duplica", async () => {
    const category = buildNewCategory({ id: ID });
    const first = await categories.create(category);

    const again = await categories.create(category);

    expect(again).toEqual({ status: 200, body: first.body });
  });

  test("con otro contenido responde 409", async () => {
    const category = buildNewCategory({ id: ID });
    await categories.create(category);

    const res = await categories.create({ ...category, essential: true });

    expect(res).toMatchObject(failsWith(409, "id_already_used"));
  });
});

test("no deja cambiar el tipo", async () => {
  const { body } = await categories.create(buildNewCategory({ kind: "expense" }));
  const change = { kind: "income" } as unknown as Parameters<typeof categories.edit>[1];

  const res = await categories.edit(body.id, change);

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});

test("archiva y restaura", async () => {
  const { body } = await categories.create(buildNewCategory());

  const archived = await categories.archive(body.id);
  const restored = await categories.restore(body.id);

  expect(archived.body.archived).toBe(true);
  expect(restored.body.archived).toBe(false);
});

type Categories = typeof categories;
type Change = (their: Categories, id: string) => ReturnType<Categories["edit"]>;
const CHANGES: [string, Change, Partial<Category>][] = [
  ["editar", (their, id) => their.edit(id, { name: "Otra" }), { name: "Otra" }],
  ["archivar", (their, id) => their.archive(id), { archived: true }],
  ["restaurar", (their, id) => their.restore(id), { archived: false }],
];

describe("la de otra persona", () => {
  let beto: Categories;
  beforeEach(async () => {
    beto = createCategories(await signedInClient("beto"));
  });

  test("no se ve", async () => {
    const { status } = await categories.create(buildNewCategory());

    const list = await beto.list();

    expect(status).toBe(201);
    expect(list).toEqual([]);
  });

  test.each(CHANGES)("no se puede %s", async (_, change) => {
    const { body } = await categories.create(buildNewCategory());

    const res = await change(beto, body.id);

    expect(res).toMatchObject(failsWith(404, "category_not_found"));
    expect(await categories.list()).toEqual([body]);
  });
});

describe("id en la URL", () => {
  test.each(CHANGES)("acepta mayúsculas al %s", async (_, change, expected) => {
    const id = "ABCDEF11-1111-4111-8111-111111111111";
    const { body } = await categories.create(buildNewCategory({ id }));

    const res = await change(categories, id);

    expect(res).toEqual({ status: 200, body: { ...body, ...expected } });
  });

  test.each(CHANGES)("si no es UUID responde 404 al %s", async (_, change) => {
    const res = await change(categories, "no-es-uuid");

    expect(res).toMatchObject(failsWith(404, "not_found"));
  });
});
