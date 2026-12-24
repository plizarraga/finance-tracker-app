import { expect, type Page, test } from "@playwright/test";
import { changeResponse } from "../support/api.ts";

/** Hace como si tocaran tantas plantillas, sin cambiar lo guardado. */
const showDue = (page: Page, count: number) =>
  changeResponse(page, /\/api\/v1\/templates$/, (body) => {
    const [template] = (body as { templates: object[] }).templates;
    const templates = Array.from({ length: count }, (_, index) => ({
      ...template,
      id: `due-${index}`,
      nextDate: "2026-01-01",
    }));
    return { templates };
  });

/** Dónde queda cada enlace de la barra, con su icono y su nombre. */
const layoutOf = (page: Page) =>
  page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => {
        const text = document.createRange();
        const name = [...link.childNodes].find(({ nodeType }) => nodeType === Node.TEXT_NODE);
        if (name) text.selectNodeContents(name);
        return [link, link.querySelector("svg"), text].map((part) => {
          const { x, y, width, height } = part?.getBoundingClientRect() ?? {};
          return [x, y, width, height];
        });
      }),
    );

test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

for (const [width, isMobile] of [
  [320, true],
  [1280, false],
] as const) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile, hasTouch: isMobile });

    test("la burbuja no mueve ni ensancha nada de la barra", async ({ page }) => {
      await showDue(page, 0);
      await page.goto("/cuentas/ajustes");
      const register = page.getByRole("link", { name: /^Registrar/ });
      await expect(register).toHaveText("Registrar");
      await expect(page.getByRole("link", { name: "Tú" })).toHaveText(/^P/);
      await page.evaluate(() => document.fonts.ready);
      const before = await layoutOf(page);

      await page.unrouteAll();
      await showDue(page, 12);
      await page.reload();
      await expect(register).toHaveAccessibleName("Registrar, 12 plantillas tocan");
      await expect(register.getByText("9+")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);

      expect(await layoutOf(page)).toEqual(before);
    });
  });
}

for (const width of [320, 390]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: 568 } });

    test("los nombres de las cuatro pestañas caben en un renglón, cada uno en la suya", async ({
      page,
    }) => {
      await page.goto("/cuentas/ajustes");
      const tabs = page.getByRole("navigation", { name: "Principal" }).getByRole("link");
      await expect(tabs).toHaveText([/Registrar$/, "Movimientos", "Cuentas", /Tú$/]);
      await page.evaluate(() => document.fonts.ready);

      const labels = await tabs.evaluateAll((links) =>
        links.map((link) => {
          const range = document.createRange();
          range.selectNodeContents(link.lastChild ?? link);
          const text = range.getBoundingClientRect();
          const tab = link.getBoundingClientRect();
          return {
            name: link.lastChild?.textContent,
            lines: range.getClientRects().length,
            // Con aire a los lados: el ancho del texto cambia un poco entre sistemas.
            fits: text.left >= tab.left + 1 && text.right <= tab.right - 1,
          };
        }),
      );

      expect(labels).toEqual(
        ["Registrar", "Movimientos", "Cuentas", "Tú"].map((name) => ({
          name,
          lines: 1,
          fits: true,
        })),
      );
    });
  });
}
