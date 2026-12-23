import { expect, test } from "@playwright/test";

test("registra con una plantilla de un toque y lo deshace", async ({ page }) => {
  await page.goto("/registrar");
  const phone = page.getByRole("button", { name: /^Celular/ });
  await expect(phone).toContainText("Toca hoy");

  // Dos toques seguidos son uno.
  await phone.dblclick();
  await expect(page.getByText("Celular, $300 guardado")).toBeVisible();
  await expect(phone).not.toContainText("Toca hoy");

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("link", { name: "Buscar plantilla" })).toBeVisible();
  await expect(phone).toContainText("Toca hoy");
  await page.goto("/movimientos");
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Celular" })).toHaveCount(0);
});

test("sin red no dice «guardado», y reintentar guarda uno solo", async ({ page }) => {
  await page.goto("/registrar/plantillas");
  await page.getByRole("searchbox").fill("café");
  const coffee = page.getByRole("button", { name: /^Café/ });
  await expect(coffee).toBeVisible();
  // La petición sí llega; lo que se pierde es la respuesta.
  const ids: string[] = [];
  await page.route("**/api/v1/movements", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    ids.push((route.request().postDataJSON() as { id: string }).id);
    if (ids.length > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await coffee.click();
  await expect(page.getByText("No se guardó Café.")).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/^Café, .* guardado$/)).toBeVisible();
  expect(new Set(ids).size).toBe(1);
  expect(ids).toHaveLength(2);
});

test("saltar una atrasada la quita de arriba, y deshacer la regresa", async ({ page }) => {
  await page.goto("/registrar");
  const late = page.getByRole("button", { name: /^Mantenimiento/ });
  await expect(late).toContainText("Tocaba el");
  await page.getByRole("button", { name: /^Opciones de Mantenimiento/ }).click();
  await page.getByRole("button", { name: "Saltar esta vez" }).click();
  await expect(page.getByText(/se saltó esta vez$/)).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(late).toContainText("Tocaba el");
});
