import { expect, test } from "@playwright/test";
import { loseFirstResponse } from "../support/api.ts";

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

test("sin red no dice «guardado», y reintentar guarda uno solo", async ({ page }) => {
  await page.goto("/registrar/plantillas");
  await page.getByRole("searchbox").fill("café");
  const coffee = page.getByRole("button", { name: /^Café/ });
  await expect(coffee).toBeVisible();
  const ids = await loseFirstResponse(page);
  await coffee.click();
  await expect(page.getByText("No se guardó Café.")).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/^Café, .* guardado$/)).toBeVisible();
  expect(new Set(ids).size).toBe(1);
  expect(ids).toHaveLength(2);
});

test("si se cierra la app sin saber si se guardó, tocarla otra vez no la duplica", async ({
  page,
}) => {
  await page.goto("/registrar/plantillas");
  const coffee = page.getByRole("button", { name: /^Café/ });
  await expect(coffee).toBeVisible();
  const ids = await loseFirstResponse(page);
  await coffee.click();
  await expect(page.getByText("No se guardó Café.")).toBeVisible();
  await page.reload();
  await coffee.click();
  await expect(page.getByText(/^Café, .* guardado$/)).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
});

test("si tocaba hoy y se pierde la respuesta, tocar la fila deja un solo cargo", async ({
  page,
}) => {
  await page.goto("/registrar");
  const phone = page.getByRole("button", { name: /^Celular/ });
  await expect(phone).toContainText("Hoy");
  await loseFirstResponse(page);
  await phone.click();
  await expect(page.getByText("No se guardó Celular.")).toBeVisible();
  // Al abrir otra vez, la plantilla ya trae la fecha que sigue.
  await page.reload();
  await expect(phone).toBeVisible();
  await expect(phone).not.toContainText("Hoy");
  await phone.click();
  await expect(page.getByText("Celular, $300 guardado")).toBeVisible();

  await page.goto("/movimientos");
  const charges = page.getByRole("listitem").filter({ hasText: "Celular" });
  await expect(charges).toHaveCount(1);
  // Borrarlo la deja como estaba, para las demás pruebas.
  await charges.click();
  await page.getByRole("button", { name: "Borrar gasto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar gasto" }).click();
  await expect(page.getByText("Se borró Celular")).toBeVisible();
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
