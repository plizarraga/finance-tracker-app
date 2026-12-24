import { expect, type Page, test } from "@playwright/test";
import { settle } from "../support/settle.ts";

const CASES = [
  { link: "Gasto", labels: ["Categoría", "Cuenta", "Fecha", "Nombre"], proposed: /^Cuenta: ./ },
  { link: "Ingreso", labels: ["Categoría", "Cuenta", "Fecha", "Nombre"], proposed: /^Cuenta: ./ },
  {
    link: "Transferir",
    labels: ["Sale de", "A dónde va", "Fecha", "Nombre"],
    proposed: /^Sale de: ./,
  },
];

const cell = (page: Page, label: string) =>
  page.getByRole("button", { name: new RegExp(`^${label}(:|$)`) });

/** Las cuentas que se proponen no llegan hasta llamar lo que devuelve. */
async function holdProposals(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/movements\?type=\w+&limit=1$/, async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
}

for (const { link, labels, proposed } of CASES) {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ] as const) {
    test(`en ${link}, a ${width} px, nada se mueve al llegar la cuenta`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const release = await holdProposals(page);
      await page.goto("/registrar");
      await page.getByRole("link", { name: link }).click();
      await expect(cell(page, "Fecha")).toBeVisible();
      await settle(page);
      const measured = [
        ...labels.map((label) => cell(page, label)),
        page.getByLabel("Monto"),
        page.getByRole("button", { name: "Guardar" }),
      ];
      const measure = () => Promise.all(measured.map((one) => one.boundingBox()));
      const account = page.getByRole("button", { name: proposed });
      await expect(account).toHaveCount(0);
      const before = await measure();
      expect(before).not.toContain(null);

      release();
      await expect(account).toBeVisible();
      await settle(page);

      expect(await measure()).toEqual(before);
    });
  }
}

test("con los nombres más largos la card no crece y todo cabe", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/registrar/otro");
  await expect(page.getByRole("button", { name: /^Cuenta: ./ })).toBeVisible();
  const category = cell(page, "Categoría");
  // Antes de medir: un monto largo se escribe más chico y sube la card.
  await page.keyboard.type("12345.67");
  await expect(page.getByRole("button", { name: "Elige la categoría" })).toBeVisible();
  await settle(page);
  const before = await category.boundingBox();

  await category.click();
  const LONG = "Regalos y celebraciones familiares";
  await page.getByRole("dialog").getByRole("button", { name: LONG }).click();

  await expect(page.getByRole("button", { name: `Categoría: ${LONG}`, exact: true })).toBeVisible();
  await settle(page);
  expect(await category.boundingBox()).toEqual(before);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(await overflow()).toBe(0);
});
