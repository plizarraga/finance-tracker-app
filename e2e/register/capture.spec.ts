import { expect, type Page, test } from "@playwright/test";
import { archiveCategory, createCategory, rememberData } from "../support/api.ts";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

/** Deja la base como estaba: la comparten todas las pruebas. */
let restore = async () => {};
test.beforeEach(async ({ page }) => {
  restore = await rememberData(page);
});
test.afterEach(() => restore());

test("captura con el teclado de la pantalla y lo deshace", async ({ page }) => {
  await page.goto("/registrar");
  await button(page, /^Despensa/).click();
  for (const key of ["8", "4", "5", "Punto decimal", "5"]) await button(page, key).click();
  await expect(page.getByLabel("Monto")).toHaveText("$845.5");
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Guardado: −$845.50" })).toBeVisible();

  await button(page, "Deshacer").click();
  await expect(page.getByLabel("Monto")).toHaveText("$845.5");
  await page.goto("/movimientos");
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "$845.50" })).toHaveCount(0);
});

test("registra un gasto con el teclado físico, lo cambia y lo borra", async ({ page }) => {
  await page.goto("/registrar");
  await page.getByRole("link", { name: "Gasto" }).click();
  await expect(button(page, "Punto decimal")).toBeVisible();
  await page.keyboard.type("123.40");
  // Con la cuenta ya propuesta; antes, Enter preguntaría primero por ella.
  await expect(button(page, "Elige la categoría")).toBeVisible();
  await page.keyboard.press("Enter");

  // Falta la categoría: guardar la pide. La hoja atrapa el foco y al cerrarse lo devuelve.
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(":focus")).toHaveCount(1);
  // Al dar la vuelta, el foco pasa por el navegador y por la hoja misma, pero nunca por lo de atrás.
  const focusedBehind = page.locator("body :focus:not(dialog, dialog *)");
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    expect(await focusedBehind.count()).toBe(0);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await button(page, "Elige la categoría").click();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(button(page, "Elige la categoría")).toBeFocused();
  await button(page, "Elige la categoría").click();
  await button(page, "Restaurantes").click();
  await button(page, "Guardar").click();
  await button(page, "Listo").click();

  await page.goto("/movimientos");
  const row = page.getByRole("listitem").filter({ hasText: "$123.40" });
  await row.click();
  await page.getByLabel("Nombre", { exact: true }).fill("Cena de prueba");
  await page.getByLabel("Monto").fill("321.50");
  await button(page, "Guardar").click();
  const changed = page.getByRole("listitem").filter({ hasText: "Cena de prueba" });
  await expect(changed).toContainText("$321.50");
  await expect(row).toHaveCount(0);

  await changed.click();
  await button(page, "Borrar gasto").click();
  const question = page.getByRole("dialog", { name: "¿Borrar «Cena de prueba»?" });
  await expect(question.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(question).toHaveCount(0);
  await expect(button(page, "Borrar gasto")).toBeFocused();
  await button(page, "Borrar gasto").click();
  await question.getByRole("button", { name: "Borrar gasto" }).dblclick();
  await expect(page.getByText(/^Se borró/)).toBeVisible();
  await expect(changed).toHaveCount(0);
  await button(page, "Deshacer").click();
  await expect(changed).toHaveCount(1);
});

test("deshacer un borrado lo regresa aunque su categoría se haya archivado", async ({ page }) => {
  await page.goto("/registrar");
  const category = await createCategory(page, "Curso de verano");
  await page.goto("/registrar/otro");
  await expect(button(page, "Punto decimal")).toBeVisible();
  await page.keyboard.type("1,234");
  await button(page, "Elige la categoría").click();
  await button(page, "Curso de verano").click();
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Guardado: −$1,234" })).toBeVisible();

  await page.goto("/movimientos");
  const row = page.getByRole("listitem").filter({ hasText: "Curso de verano" });
  await row.click();
  await button(page, "Borrar gasto").click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar gasto" }).click();
  await expect(page.getByText(/^Se borró/)).toBeVisible();
  await archiveCategory(page, category);
  await button(page, "Deshacer").click();
  await expect(row).toContainText("$1,234");
  await page.reload();
  await expect(row).toHaveCount(1);
});

test("al volver de un movimiento la lista sigue donde estaba", async ({ page }) => {
  await page.goto("/movimientos");
  const rows = page.getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  const firstPage = await rows.count();
  await rows.last().scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(firstPage);
  const loaded = await rows.count();
  const row = rows.nth(firstPage + 2);
  // Al centro: bajo la barra, el clic desplazaría la lista después de medirla.
  await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const before = await page.evaluate(() => scrollY);
  await row.click();
  await expect(page.getByRole("button", { name: "Volver" })).toBeVisible();
  await button(page, "Volver").click();
  await expect(row).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(loaded);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});
