import { expect, type Page, test } from "@playwright/test";
import {
  archiveCategory,
  createCategory,
  deleteMovement,
  readMovementIds,
} from "../support/api.ts";

// Sin red, la app solo abre si el service worker ya la guardó.
test.use({ serviceWorkers: "allow" });

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

/** Registrar, con la app ya guardada para abrirse sin red. */
async function openInstalled(page: Page) {
  await page.goto("/registrar");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(button(page, /^Celular/)).toContainText("Hoy");
}

async function captureGroceries(page: Page) {
  await button(page, /^Despensa/).click();
  for (const key of ["8", "4", "5"]) await button(page, key).click();
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Por enviar: −$845" })).toBeVisible();
  await button(page, "Listo").click();
}

/** Los movimientos que ya había, si la prueba guarda otros. */
let before: string[] | undefined;
test.afterEach(async ({ page }) => {
  if (!before) return;
  const kept = before;
  before = undefined;
  for (const id of await readMovementIds(page)) {
    if (!kept.includes(id)) await deleteMovement(page, id);
  }
});

test("sin red registra dos, se puede cerrar y abrir la app, y al volver se guardan esos dos", async ({
  page,
  context,
}) => {
  await openInstalled(page);
  const saved = await readMovementIds(page);
  before = saved;
  await context.setOffline(true);
  await button(page, /^Celular/).click();
  await expect(page.getByText("Celular, $300 quedó en el teléfono")).toBeVisible();
  await captureGroceries(page);
  const status = button(page, "Sin conexión. 2 se van a enviar después.");
  await expect(status).toBeVisible();

  await page.reload();
  await expect(status).toBeVisible();
  await expect(button(page, /^Celular/)).not.toContainText("Hoy");
  expect(await readMovementIds(page)).toEqual(saved);

  await context.setOffline(false);
  await expect(page.getByText("Ya se envió todo.")).toBeVisible();
  const added = (await readMovementIds(page)).filter((id) => !saved.includes(id));
  expect(added).toHaveLength(2);

  // Abrirla otra vez no los manda de nuevo.
  await page.reload();
  await expect(button(page, /^Celular/)).not.toContainText("Hoy");
  expect(await readMovementIds(page)).toHaveLength(saved.length + 2);
});

test("lo que ya no se acepta al volver la red se ve con su motivo, y se puede quitar", async ({
  page,
  context,
}) => {
  await openInstalled(page);
  const category = await createCategory(page, "Taller de cerámica");
  await page.goto("/registrar/otro");
  await button(page, "Categoría").click();
  await button(page, "Taller de cerámica").click();
  const saved = await readMovementIds(page);
  await context.setOffline(true);
  await page.keyboard.type("350");
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Por enviar: −$350" })).toBeVisible();
  await button(page, "Listo").click();
  // Mientras tanto, desde otro teléfono.
  await archiveCategory(page, category);

  await context.setOffline(false);
  await button(page, "1 no se pudo enviar.").click();
  const list = page.getByRole("dialog", { name: "Por enviar" });
  await list.getByRole("button", { name: /^Taller de cerámica.*archivada/ }).click();
  await button(page, "Quitar").click();
  await button(page, "Quitar gasto").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "1 no se pudo enviar.")).toHaveCount(0);
  expect(await readMovementIds(page)).toEqual(saved);
});
