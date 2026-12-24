import { expect, test } from "@playwright/test";
import { simulateSaves } from "../support/saves.ts";
import {
  DESKTOP_FORMS,
  DESKTOP_SCREENS,
  openScreen,
  type Screen,
  SCREENS,
  SIGNED_OUT_SCREENS,
  SUBMIT,
} from "../support/screens.ts";
import { settle } from "../support/settle.ts";
import { findTargetProblems } from "../support/tap-targets.ts";

function measure(screen: Screen) {
  test(`${screen.name}: todo se puede tocar`, async ({ page }) => {
    await openScreen(page, screen);
    expect(await findTargetProblems(page)).toEqual([]);
  });
}

test.beforeEach(({ page }) => simulateSaves(page));
/** La app vuelve a pedir datos de fondo: una respuesta cambiada a medias no debe tirar la prueba al cerrar. */
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

for (const width of [320, 390]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: width === 320 ? 568 : 844 } });
    SCREENS.forEach(measure);

    test.describe("sin sesión", () => {
      test.use({ storageState: { cookies: [], origins: [] } });
      SIGNED_OUT_SCREENS.forEach(measure);
    });
  });
}

for (const width of [1024, 1280, 1600]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 }, isMobile: false, hasTouch: false });
    DESKTOP_SCREENS.forEach(measure);

    for (const screen of DESKTOP_FORMS) {
      test(`${screen.name}: conserva la barra y el botón sigue a los campos`, async ({ page }) => {
        await openScreen(page, screen);
        await expect(page.getByRole("link", { name: "Movimientos" })).toBeVisible();
        await settle(page);
        const submit = page.locator("form").getByRole("button", { name: SUBMIT });
        const button = await submit.boundingBox();
        const title = await page.getByRole("heading", { level: 1 }).boundingBox();
        const lastRow = await page.locator("form .rounded-card").last().boundingBox();
        if (!button || !title || !lastRow) throw new Error("Falta una parte del formulario");
        expect(button.width).toBe(448);
        expect(title.y).toBeLessThan(130);
        // Entre la última card y el botón cabe, a lo más, una nota.
        const gap = button.y - (lastRow.y + lastRow.height);
        expect(gap).toBeGreaterThanOrEqual(23.5);
        expect(gap).toBeLessThan(100);
      });
    }
  });
}
