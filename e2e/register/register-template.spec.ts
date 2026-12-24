import { expect, test } from "@playwright/test";
import { loseFirstResponse, rememberData } from "../support/api.ts";

/** Deja la base como estaba: la comparten todas las pruebas. */
let restore = async () => {};
test.beforeEach(async ({ page }) => {
  restore = await rememberData(page);
});
test.afterEach(() => restore());

test("registra con una plantilla de un toque y lo deshace", async ({ page }) => {
  await page.goto("/registrar");
  const phone = page.getByRole("button", { name: /^Celular/ });
  await expect(phone).toContainText("Hoy");

  // Dos toques seguidos son uno.
  await phone.dblclick();
  await expect(page.getByText("Celular, $300 guardado")).toBeVisible();
  await expect(phone).not.toContainText("Hoy");

  await page.getByRole("button", { name: "Deshacer" }).click();
  // El aviso se va del todo, sin dejar otro.
  await expect(page.getByRole("status").filter({ hasText: /./ })).toHaveCount(0);
  await expect(phone).toContainText("Hoy");
  await page.goto("/movimientos");
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Celular" })).toHaveCount(0);
});

test("sin respuesta no dice «guardado», y se manda sola con el mismo id", async ({ page }) => {
  await page.goto("/registrar/plantillas");
  await page.getByRole("searchbox").fill("café");
  const coffee = page.getByRole("button", { name: /^Café/ });
  await expect(coffee).toBeVisible();
  const ids = await loseFirstResponse(page);
  await coffee.click();
  await expect(page.getByText(/^Café, .* quedó en el teléfono$/)).toBeVisible();
  // Volver a la app la manda, sin tocar nada.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
});

test("si tocaba hoy y se pierde la respuesta, al abrir la app se manda sola y queda un solo cargo", async ({
  page,
}) => {
  await page.goto("/registrar");
  const phone = page.getByRole("button", { name: /^Celular/ });
  await expect(phone).toContainText("Hoy");
  const ids = await loseFirstResponse(page);
  await phone.click();
  await expect(page.getByText("Celular, $300 quedó en el teléfono")).toBeVisible();
  await expect(phone).not.toContainText("Hoy");
  await page.reload();
  await expect(page.getByText("Ya se envió todo.")).toBeVisible();
  await expect(phone).not.toContainText("Hoy");
  expect(new Set(ids).size).toBe(1);

  await page.goto("/movimientos");
  const charges = page.getByRole("listitem").filter({ hasText: "Celular" });
  await expect(charges).toHaveCount(1);
  // Borrarlo la deja como estaba.
  await charges.click();
  await page.getByRole("button", { name: "Borrar gasto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar gasto" }).click();
  await expect(page.getByText("Se borró «Celular»")).toBeVisible();
  await page.goto("/registrar");
  await expect(phone).toContainText("Hoy");
});

test("saltar una atrasada la quita de arriba, y deshacer la regresa", async ({ page }) => {
  await page.goto("/registrar");
  const due = page.getByRole("region", { name: "Te toca" });
  const late = due.getByRole("button", { name: /^Mantenimiento/ });
  await expect(late).toBeVisible();
  await page.getByRole("button", { name: /^Opciones de Mantenimiento/ }).click();
  await page.getByRole("button", { name: "Saltar esta vez" }).click();
  await expect(page.getByText(/se saltó esta vez$/)).toBeVisible();
  await expect(late).toHaveCount(0);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(late).toBeVisible();
});

test("adelantar una a la que le falta más de una semana la pasa a la siguiente, y borrarla la regresa", async ({
  page,
}) => {
  await page.goto("/registrar/plantillas");
  const insurance = page.getByRole("button", { name: /^Seguro del departamento/ });
  await expect(insurance).toBeVisible();
  const before = (await insurance.textContent()) ?? "";
  await page.getByRole("button", { name: "Opciones de Seguro del departamento" }).click();
  await page.getByRole("button", { name: "Registrar con otro monto o fecha" }).click();
  const option = page.getByRole("button", { name: /^Es la del/ });
  await option.click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Listo" })).toBeVisible();
  await expect(page.getByText(/^Es la del/)).toBeVisible();

  await page.goto("/registrar/plantillas");
  await expect(insurance).not.toHaveText(before);

  // Borrarlo la deja como estaba.
  await page.goto("/movimientos");
  await page.getByRole("listitem").filter({ hasText: "Seguro del departamento" }).first().click();
  await page.getByRole("button", { name: "Borrar gasto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar gasto" }).click();
  await expect(page.getByText("Se borró «Seguro del departamento»")).toBeVisible();
  await page.goto("/registrar/plantillas");
  await expect(insurance).toHaveText(before);
});
