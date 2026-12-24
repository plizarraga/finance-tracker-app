import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { formatCents, parseCents } from "contract";
import { settle } from "../support/settle.ts";

test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const periodHeading = (page: Page) => page.getByRole("heading", { level: 1 });

/** Los montos del CSV, que van al final salvo por la nota. Los datos de prueba no traen comas ni comillas. */
const amountsOf = (rows: string[]) => rows.map((row) => parseCents(row.split(",")[6] ?? "") ?? 0);

test("abre una categoría desde Mes, y volver regresa al mismo mes", async ({ page }) => {
  await page.goto("/mes");
  await expect(button(page, "Mes siguiente")).toBeDisabled();
  await button(page, "Mes anterior").click();
  await expect(page.getByText(/^Gastaste .+ que tu promedio\.$/)).toBeVisible();
  const month = await periodHeading(page).innerText();
  const category = page.getByRole("listitem").filter({ hasText: "Súper" });
  const spent = /\$[\d,]+\.\d\d/.exec(await category.innerText())?.[0] ?? "";

  await category.getByRole("link").click();

  await expect(page.getByRole("table", { name: /^Movimientos en/ })).toBeVisible();
  await expect(page.getByText(spent, { exact: true })).toBeVisible();
  await page.goBack();
  await expect(periodHeading(page)).toHaveText(month);
});

test("descarga en CSV los movimientos del mes que se ve", async ({ page }) => {
  await page.goto("/movimientos");
  const download = button(page, /^Descargar .+ de \d{4}$/);
  const currentMonth = await download.innerText();
  await button(page, "Mes anterior").click();
  // Mientras llega el otro mes, la tabla y el botón siguen siendo del que se veía.
  await expect(download).not.toHaveText(currentMonth);
  const month = new URL(page.url()).searchParams.get("mes") ?? "";
  const downloading = page.waitForEvent("download");

  await download.click();

  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(new RegExp(`^movimientos-${month}-[a-z]+\\.csv$`));
  const csv = await readFile(await file.path(), "utf8");
  const [header, ...rows] = csv.trimEnd().split("\r\n");
  expect(header).toBe("\uFEFFFecha,Tipo,Nombre,Categoría,Cuenta,Cuenta de destino,Monto,Nota");
  expect(rows.filter((row) => !row.startsWith(month))).toEqual([]);
  // Lo gastado en el archivo es el total que dice la pantalla.
  const expenses = amountsOf(rows.filter((row) => row.split(",")[1] === "Gasto"));
  const spent = -expenses.reduce((sum, cents) => sum + cents, 0);
  await expect(page.getByText(`$${formatCents(spent)}`, { exact: true })).toBeVisible();
});

test("el panel del periodo se usa con el teclado, y al cerrarlo el foco regresa a su nombre", async ({
  page,
}) => {
  await page.goto("/mes?mes=2025-09");
  const name = button(page, "Septiembre de 2025");
  await name.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Elige un mes" });
  await expect(sheet.getByRole("button", { name: "Septiembre de 2025" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(name).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(sheet.getByRole("button", { name: "Septiembre de 2025" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(periodHeading(page)).toHaveText("Octubre de 2025");
  await expect(sheet).toBeHidden();
  await expect(button(page, "Octubre de 2025")).toBeFocused();
});

test("con la sesión vencida, descargar lleva a iniciar sesión", async ({ page }) => {
  await page.goto("/movimientos");
  const download = button(page, /^Descargar .+ de \d{4}$/);
  await expect(download).toBeVisible();
  await page.context().clearCookies();

  await download.click();

  await expect(page.getByRole("heading", { name: "Inicia sesión" })).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("el nombre del mes cabe en un renglón, y las flechas no se mueven al cambiarlo", async ({
      page,
    }) => {
      const next = button(page, "Mes siguiente");
      await page.goto("/mes?mes=2025-05");
      await expect(periodHeading(page)).toHaveText("Mayo de 2025");
      await settle(page);
      const short = await next.boundingBox();

      await page.goto("/mes?mes=2025-09");
      await expect(periodHeading(page)).toHaveText("Septiembre de 2025");
      await settle(page);

      expect(await next.boundingBox()).toEqual(short);
      expect(
        await button(page, "Septiembre de 2025").evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    });
  });
}
