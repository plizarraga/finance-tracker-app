import { expect, test } from "@playwright/test";
import { createCategory, rememberData } from "../support/api.ts";
import { settle } from "../support/settle.ts";
import { findTargetProblems } from "../support/tap-targets.ts";

/** Deja la base como estaba: la comparten todas las pruebas. */
let restore = async () => {};
test.beforeEach(async ({ page }) => {
  restore = await rememberData(page);
});
test.afterEach(() => restore());

test("con muchas categorías se busca la que se quiere en la hoja", async ({ page }) => {
  await page.goto("/registrar");
  for (const name of ["Farmacia de la esquina", "Mascotas", "Papelería", "Estacionamiento"]) {
    await createCategory(page, name);
  }
  await page.goto("/registrar/otro");
  await page.getByRole("button", { name: "Categoría" }).click();

  const sheet = page.getByRole("dialog", { name: "¿En qué fue?" });
  const search = sheet.getByRole("searchbox", { name: "Buscar categoría" });
  const options = sheet.locator("button[aria-pressed]");
  await expect(options).toHaveCount(14);
  // Enfocado sacaría el teclado del teléfono.
  await expect(search).not.toBeFocused();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await findTargetProblems(page)).toEqual([]);
  }

  const top = (await search.boundingBox())?.y;
  await search.fill("ESQ farm");
  await expect(options).toHaveText(["Farmacia de la esquina"]);
  await settle(page);
  expect((await search.boundingBox())?.y).toBe(top);
  await search.fill("macia");
  await expect(sheet.getByText("Nada coincide con «macia».")).toBeVisible();
  await settle(page);
  expect((await search.boundingBox())?.y).toBe(top);
  await sheet.getByRole("button", { name: "Borrar búsqueda" }).click();
  await search.fill("masc");
  await options.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Categoría: Mascotas" })).toBeVisible();
});
