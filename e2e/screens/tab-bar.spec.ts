import { expect, test } from "@playwright/test";

for (const width of [320, 390]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: 568 } });

    test("los nombres de las cuatro pestañas caben en un renglón, cada uno en la suya", async ({
      page,
    }) => {
      await page.goto("/cuentas/ajustes");
      const tabs = page.getByRole("navigation", { name: "Principal" }).getByRole("link");
      await expect(tabs).toHaveText(["Registrar", "Movimientos", "Cuentas", /Preferencias$/]);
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
        ["Registrar", "Movimientos", "Cuentas", "Preferencias"].map((name) => ({
          name,
          lines: 1,
          fits: true,
        })),
      );
    });
  });
}
