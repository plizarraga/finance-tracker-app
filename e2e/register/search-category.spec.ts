import { expect, test } from "@playwright/test";
import { archiveCategory, createCategory } from "../support/api.ts";
import { settle } from "../support/settle.ts";
import { findTargetProblems } from "../support/tap-targets.ts";

/** Las categorías de más: las demás pruebas cuentan con las de siempre. */
const created: string[] = [];
test.afterEach(async ({ page }) => {
  for (const id of created.splice(0)) await archiveCategory(page, id);
});

test("con muchas categorías se busca la que se quiere en la hoja", async ({ page }) => {
  await page.goto("/registrar");
  for (const name of ["Farmacia de la esquina", "Mascotas", "Papelería", "Estacionamiento"]) {
    created.push(await createCategory(page, name));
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
  await expect(sheet.getByText("Ninguna categoría se llama así.")).toBeVisible();
  await settle(page);
  expect((await search.boundingBox())?.y).toBe(top);
  await sheet.getByRole("button", { name: "Borrar búsqueda" }).click();
  await search.fill("masc");
  await options.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Categoría: Mascotas" })).toBeVisible();
});
