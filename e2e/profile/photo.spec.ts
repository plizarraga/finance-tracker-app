import { expect, type Locator, type Page, test } from "@playwright/test";
import { removePhoto } from "../support/api.ts";
import { drawNoise, drawVerticalPhoto } from "../support/picture.ts";

const PHOTO_API = "**/api/v1/profile/photo";

const circle = (page: Page) => page.getByRole("button", { name: "Editar foto" });
const tab = (page: Page) => page.getByRole("link", { name: "Preferencias" });

/** Por el menú, como la persona. */
async function choose(page: Page, buffer: Buffer) {
  await circle(page).click();
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Elegir foto" }).click();
  await (await picker).setFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer });
}

/** El tamaño de la imagen y los colores en cada esquina y en cada cuarto, como se ven. */
const look = (image: Locator) =>
  image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const { naturalWidth: width, naturalHeight: height } = element;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Sin canvas");
    context.drawImage(element, 0, 0);
    const colorAt = (x: number, y: number) => {
      const [red = 0, green = 0, blue = 0] = context.getImageData(x * width, y * height, 1, 1).data;
      return [red, green, blue].map((channel) => (channel > 127 ? "f" : "0")).join("");
    };
    const rowAt = (y: number) => [0.02, 0.25, 0.75, 0.98].map((x) => colorAt(x, y));
    return { width, height, rows: [0.02, 0.25, 0.75, 0.98].map(rowAt) };
  });

const TOP = ["f00", "f00", "0f0", "0f0"];
const BOTTOM = ["00f", "00f", "ff0", "ff0"];
/** Derecha y con el centro completo: nada de lo negro que sobraba. */
const UPRIGHT = { width: 256, height: 256, rows: [TOP, TOP, BOTTOM, BOTTOM] };

test.beforeEach(({ page }) => page.goto("/cuentas/ajustes"));
// Todas las pruebas comparten la base.
test.afterEach(({ page }) => removePhoto(page));

test("una foto vertical del teléfono se ve derecha y recortada al centro, y se puede quitar", async ({
  page,
}) => {
  await choose(page, await drawVerticalPhoto(page));
  await expect(circle(page).locator("img")).toBeVisible();
  const chosen = await look(circle(page).locator("img"));

  await page.reload();
  const afterReload = await look(tab(page).locator("img"));
  await circle(page).click();
  await page.getByRole("button", { name: "Quitar foto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar foto" }).click();

  expect(chosen).toEqual(UPRIGHT);
  expect(afterReload).toEqual(UPRIGHT);
  await expect(circle(page)).toHaveText("PEditar foto");
  await page.reload();
  await expect(tab(page)).toHaveText("PPreferencias");
});

test("una imagen muy pesada también cabe", async ({ page }) => {
  const noise = await drawNoise(page, 1200);
  const response = page.waitForResponse(PHOTO_API);

  await choose(page, noise);

  expect(noise.length).toBeGreaterThan(1_000_000);
  expect((await response).status()).toBe(204);
  await expect(circle(page).locator("img")).toBeVisible();
});

test("un archivo que no es una imagen se dice, y siguen las iniciales", async ({ page }) => {
  await choose(page, Buffer.from("esto no es una foto"));

  await expect(page.getByRole("alert")).toHaveText(
    "No se pudo leer esa imagen. Prueba con otra, en JPG o PNG.",
  );
  await expect(circle(page)).toHaveText("PEditar foto");
});
