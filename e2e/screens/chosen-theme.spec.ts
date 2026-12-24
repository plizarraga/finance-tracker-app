import { expect, test } from "@playwright/test";

for (const [chosen, system, scrim] of [
  ["light", "dark", "rgba(8, 10, 22, 0.5)"],
  ["dark", "light", "rgba(0, 0, 0, 0.62)"],
] as const) {
  test(`con el tema ${chosen} elegido, el fondo de las hojas no sigue al del sistema`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: system });
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), chosen);
    await page.goto("/registrar");
    await page.getByRole("button", { name: "Opciones de Celular" }).click();

    const color = await page
      .getByRole("dialog", { name: "Celular" })
      .evaluate((dialog) => getComputedStyle(dialog, "::backdrop").backgroundColor);

    expect(color).toBe(scrim);
  });
}
