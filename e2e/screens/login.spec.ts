import { expect, type Page, test } from "@playwright/test";
import { openPassword, openScreen, SIGNED_OUT_SCREENS } from "../support/screens.ts";
import { settle } from "../support/settle.ts";

test.use({ storageState: { cookies: [], origins: [] } });
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

const cover = (page: Page) => page.getByRole("heading", { level: 1, name: "Finanzas" });
const passkey = (page: Page) => page.getByRole("button", { name: "Entrar con passkey" });
const topOf = async (page: Page) => {
  await settle(page);
  return (await passkey(page).boundingBox())?.y;
};
const screen = (name: string) => {
  const found = SIGNED_OUT_SCREENS.find((one) => one.name === name);
  if (!found) throw new Error(`No existe la pantalla «${name}»`);
  return found;
};

test("Atrás del navegador regresa de la contraseña a la portada, y Adelante a la contraseña", async ({
  page,
}) => {
  await page.goto("/cuentas");
  await openPassword(page);
  const url = page.url();

  await page.goBack();
  await expect(cover(page)).toBeFocused();
  expect(page.url()).toBe(url);
  await page.goForward();

  await expect(page.getByLabel("Correo")).toBeFocused();
});

test("un rechazo que llega cuando ya se va a otra pantalla no mueve el historial", async ({
  page,
}) => {
  let reject = () => {};
  await page.route("**/api/v1/auth/sign-in/email", async (route) => {
    await new Promise<void>((resolve) => (reject = resolve));
    const error = { code: "passkey_required", message: "Ahora entras con passkey." };
    await route.fulfill({ status: 403, json: { error } });
  });
  // La pantalla a la que se va tarda en bajar: el formulario sigue a la vista, pero ya no es la entrada actual.
  let download = () => {};
  await page.route(/\/assets\/RegisterPage.*\.js/, async (route) => {
    await new Promise<void>((resolve) => (download = resolve));
    await route.continue();
  });
  await page.goto("/login?next=/mes");
  await page.evaluate(() => {
    history.replaceState({ idx: 0, key: "registrar" }, "", "/registrar");
    history.pushState({ idx: 1, key: "portada" }, "", "/login?next=/cuentas");
  });
  await openPassword(page);
  await page.getByLabel("Correo").fill("prueba@example.com");
  await page.getByLabel("Contraseña").fill("clave-de-prueba");
  const sent = page.waitForRequest("**/api/v1/auth/sign-in/email");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await sent;
  await page.evaluate(() => history.go(-2));
  await expect(page).toHaveURL("/registrar");

  const answered = page.waitForResponse("**/api/v1/auth/sign-in/email");
  reject();
  await answered;
  await settle(page);
  download();

  await expect(cover(page)).toBeVisible();
  await expect(page).toHaveURL("/login?next=%2Fregistrar");
});

test("al fallar la passkey no se mueve ningún botón", async ({ page }) => {
  await openScreen(page, screen("Iniciar sesión"));
  const before = await topOf(page);

  await screen("Iniciar sesión con una passkey que falla").open?.(page);

  await expect(page.getByRole("alert")).toBeVisible();
  expect(await topOf(page)).toBe(before);
});

test("con el teclado abierto se ven los dos campos y los dos botones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await openScreen(page, screen("Iniciar sesión con contraseña"));
  await settle(page);

  await expect(page.getByLabel("Correo")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(passkey(page)).toBeInViewport({ ratio: 1 });
});
