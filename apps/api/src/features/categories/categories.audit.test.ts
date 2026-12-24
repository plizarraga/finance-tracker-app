import { buildNewCategory, uniqueId } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createCategories } from "./test/categories.ts";

const NEW_CATEGORY = buildNewCategory({
  id: uniqueId(),
  name: "Comida",
  kind: "expense",
  essential: true,
});
/** Cómo guarda la bitácora esa categoría. */
const SAVED = { name: "Comida", kind: "expense", essential: true, archived: false };

let ana: TestClient;
let my: ReturnType<typeof createCategories>;
beforeEach(async () => {
  ana = await signedInClient("ana");
  my = createCategories(ana);
});

/** Crea la categoría y devuelve su id. */
const created = async () => (await my.create(NEW_CATEGORY)).body.id;

test("crear una categoría deja cómo quedó", async () => {
  const { result, added } = await auditedBy(ana, () => my.create(NEW_CATEGORY));

  expect(added).toEqual([
    { who: "person", what: "category.create", id: result.body.id, before: null, after: SAVED },
  ]);
});

test("cambiarla guarda cómo era y cómo quedó", async () => {
  const id = await created();

  const { added } = await auditedBy(ana, () => my.edit(id, { name: "Súper", essential: false }));

  expect(added).toEqual([
    {
      who: "person",
      what: "category.edit",
      id,
      before: SAVED,
      after: { ...SAVED, name: "Súper", essential: false },
    },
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
    { who: "person", what: "category.archive", id, before: SAVED, after: archived },
    { who: "person", what: "category.restore", id, before: archived, after: SAVED },
  ]);
});

describe("lo que no cambia nada no deja fila", () => {
  test.each<[string, number, (id: string) => Promise<{ status: number }>]>([
    ["repetir el alta", 200, () => my.create(NEW_CATEGORY)],
    ["guardar lo que ya tenía", 200, (id) => my.edit(id, { name: "Comida" })],
    ["restaurar una que no está archivada", 200, (id) => my.restore(id)],
    ["cambiar una que no existe", 404, () => my.edit(uniqueId(), { name: "Otra" })],
  ])("%s", async (_case, status, action) => {
    const id = await created();

    const { result, added } = await auditedBy(ana, () => action(id));

    expect(result.status).toBe(status);
    expect(added).toEqual([]);
  });

  test("un nombre que ya es de otra", async () => {
    const id = await created();
    await my.create(buildNewCategory({ name: "Casa", kind: "expense" }));

    const { result, added } = await auditedBy(ana, () => my.edit(id, { name: "Casa" }));

    expect(result.status).toBe(409);
    expect(added).toEqual([]);
  });
});
