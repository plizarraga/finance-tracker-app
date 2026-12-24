import { expect, type Page, test } from "@playwright/test";
import { restoreNotifications } from "../support/api.ts";
import {
  deliverNotice,
  deliverPush,
  iconBadge,
  openControlled,
  shownNotices,
  stubIcon,
  stubNoticeTray,
  stubPermission,
  stubPushSubscription,
  stubWorkerIcon,
  tapNotice,
} from "../support/push.ts";

const PATH = "/cuentas/ajustes/notificaciones";

// Los avisos llegan por el service worker.
test.use({ serviceWorkers: "allow" });

const here = (page: Page) => page.getByRole("switch", { name: "Recibir en este dispositivo" });
const closing = (page: Page) => page.getByRole("switch", { name: "Cierre de mes" });

/**
 * Lo toca y espera a que quede guardado. Las dos cosas se miran a la vez: mientras se guarda ya se ve como se pidió,
 * y si falla regresa.
 */
async function toggle(page: Page, control: typeof here, isOn: boolean) {
  await control(page).click();
  const saved = page.locator(`[aria-busy="false"][aria-checked="${isOn}"]`);
  await expect(control(page).and(saved)).toBeVisible();
}

// Queda como estaba: las pruebas comparten la base y la sesión.
test.afterEach(({ page }) => restoreNotifications(page));

test("se activa, se elige qué avisos, sigue igual al recargar y se apaga", async ({
  page,
  context,
}) => {
  await stubPermission(context, "default");
  await stubPushSubscription(context);
  await openControlled(page, PATH);
  await expect(here(page)).not.toBeChecked();

  await toggle(page, here, true);
  await toggle(page, closing, false);
  await page.reload();
  await expect(here(page)).toBeChecked();
  await expect(closing(page)).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Enviar uno de prueba" })).toBeVisible();

  await toggle(page, closing, true);
  await toggle(page, here, false);
  await page.reload();
  await expect(closing(page)).toBeChecked();
  await expect(here(page)).not.toBeChecked();
});

test("encenderlo antes de que se confirme la sesión espera, y sigue así al recargar", async ({
  page,
  context,
}) => {
  await stubPermission(context, "default");
  await stubPushSubscription(context);
  await openControlled(page, PATH);
  await expect(here(page)).not.toBeChecked();
  let confirm = () => {};
  const confirmed = new Promise<void>((resolve) => (confirm = resolve));
  await page.route("**/api/v1/session", async (route) => {
    await confirmed;
    await route.continue();
  });
  await page.reload();

  await here(page).click();
  await expect(page.getByText("Activando…")).toBeVisible();
  confirm();
  await expect(page.getByText("Llegan aunque la app esté cerrada.")).toBeVisible();
  await page.reload();
  await expect(here(page)).toBeChecked();

  // Al abrir, la app vuelve a registrar el dispositivo: apagarlo aquí espera su turno, y `afterEach` no se le adelanta.
  await toggle(page, here, false);
});

test("con el permiso bloqueado explica qué hacer y no ofrece el interruptor", async ({
  page,
  context,
}) => {
  await stubPermission(context, "denied");
  await page.goto(PATH);

  await expect(page.getByText("Los avisos están bloqueados")).toBeVisible();
  await expect(here(page)).toHaveCount(0);
  await expect(closing(page)).toBeVisible();
});

test("un push se muestra, y al tocarlo la app abre su ruta", async ({ page }) => {
  const worker = await openControlled(page, "/cuentas/ajustes/tema");
  await stubNoticeTray(worker);
  const notice = { title: "Toca una plantilla", body: "Está en Registrar." };

  await deliverNotice(page, notice, "/movimientos");
  await expect.poll(() => shownNotices(worker)).toEqual([notice]);
  await tapNotice(worker);

  await expect(page).toHaveURL(/\/movimientos$/);
  await expect(page.getByRole("heading", { name: "Movimientos" })).toBeVisible();
  expect(await shownNotices(worker)).toEqual([]);
});

test("el ícono lleva el mismo número que Registrar mientras los avisos están activos", async ({
  page,
  context,
}) => {
  await stubPermission(context, "default");
  await stubPushSubscription(context);
  await stubIcon(context);
  await openControlled(page, PATH);
  const register = page.getByRole("link", { name: /^Registrar, \d+ plantillas? tocan?$/ });
  const due = Number(/\d+/.exec((await register.getAttribute("aria-label")) ?? "")?.[0]);

  await toggle(page, here, true);
  await expect.poll(() => iconBadge(page)).toBe(due);
  await toggle(page, here, false);

  await expect.poll(() => iconBadge(page)).toBe(0);
});

test("un push pone su número en el ícono", async ({ page }) => {
  const worker = await openControlled(page, "/cuentas/ajustes/tema");
  await stubNoticeTray(worker);
  await stubWorkerIcon(worker);

  await deliverNotice(page, { title: "Aviso", body: "Uno." }, "/registrar", { bubble: 3 });

  await expect.poll(() => iconBadge(worker)).toBe(3);
  expect(await shownNotices(worker)).toHaveLength(1);
});

test("si la app ya está en esa ruta, tocar el aviso no borra lo que se escribe", async ({
  page,
}) => {
  const worker = await openControlled(page, "/movimientos/buscar");
  await stubNoticeTray(worker);
  await page.getByRole("searchbox").fill("súper");

  await deliverNotice(page, { title: "Aviso", body: "Uno." }, "/movimientos/buscar");
  await expect.poll(() => shownNotices(worker)).toHaveLength(1);
  // Se pierde si la página se vuelve a cargar.
  await page.evaluate(() => Object.assign(window, { sameLoad: true }));
  await tapNotice(worker);

  expect(await shownNotices(worker)).toEqual([]);
  expect(await page.evaluate(() => "sameLoad" in window)).toBe(true);
  await expect(page.getByRole("searchbox")).toHaveValue("súper");
});

test("un push ilegible muestra un aviso genérico", async ({ page }) => {
  const worker = await openControlled(page, "/cuentas/ajustes/tema");
  await stubNoticeTray(worker);

  await deliverPush(page, "{");

  await expect
    .poll(() => shownNotices(worker))
    .toEqual([{ title: "Finanzas", body: "Abre la app para ver qué hay de nuevo." }]);
});
