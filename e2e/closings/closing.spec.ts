import { expect, type Page, test } from "@playwright/test";
import { formatCents, parseCents } from "contract";
import { withOwnUser } from "../support/own-user.ts";

const LIMIT_CENTS = 5_000_000;
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

/** Lo que Cuentas dice que hay en una. */
async function balanceOf(page: Page, name: string): Promise<number> {
  const text = await page.getByRole("listitem").filter({ hasText: name }).innerText();
  return parseCents((/[−-]?\$[\d,]+\.\d\d/.exec(text)?.[0] ?? "").replace("−", "-")) ?? 0;
}

/** Lo que se debe de una tarjeta, que va debajo de lo que toca pagar. */
async function debtOf(page: Page, name: string): Promise<number> {
  const text = await page.getByRole("listitem").filter({ hasText: name }).innerText();
  return parseCents(/Debes\s+(\$[\d,]+\.\d\d)/.exec(text)?.[1] ?? "") ?? 0;
}

async function answer(page: Page, question: string, cents: number) {
  await expect(page.getByRole("heading", { name: question })).toBeVisible();
  await expect(button(page, "Punto decimal")).toBeVisible();
  await page.keyboard.type(formatCents(cents).replaceAll(",", ""));
  await button(page, "Comprobar").click();
}

withOwnUser();

test("cuadra las cuentas, corrige un duplicado, cierra el mes y lo reabre", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/cuentas");
  const start = page.getByRole("link", { name: "Cerrar mes" });
  await expect(page.getByText(/^Ya puedes cerrar/)).toBeVisible();
  await expect(start).toBeVisible();
  const payroll = await balanceOf(page, "Nómina");
  const cash = await balanceOf(page, "Efectivo");
  const vouchers = await balanceOf(page, "Vales de despensa");
  const investment = await balanceOf(page, "Inversión a plazo");
  const debt = await debtOf(page, "Tarjeta Azul");
  await start.click();
  await expect(page.getByRole("heading", { name: /^Cierre de/ })).toBeVisible();
  const month = /\d{4}-\d\d/.exec(page.url())?.[0];

  await answer(page, "¿Cuánto hay hoy en «Nómina»?", payroll);
  await expect(page.getByText("Cuadra al centavo")).toBeVisible();
  await button(page, "Seguir con «Efectivo»").click();

  // Un café de $57 quedó registrado dos veces.
  await answer(page, "¿Cuánto efectivo tienes hoy?", cash + 5_700);
  await expect(page.getByText("¿Registraste dos veces «Café de la esquina»?")).toBeVisible();
  await button(page, "Sí, borrar uno").click();
  await expect(page.getByRole("dialog", { name: "¿Borrar «Café de la esquina»?" })).toBeVisible();
  await button(page, "Borrar gasto").click();
  await expect(page.getByText("Cuadra al centavo")).toBeVisible();
  await button(page, "Seguir con «Vales de despensa»").click();

  // Salir a la mitad no pierde lo que ya cuadró.
  await button(page, "Seguir después").click();
  await expect(page.getByText(/^El cierre de .+ está a medias$/)).toBeVisible();
  await start.click();
  await answer(page, "¿Cuánto hay hoy en «Vales de despensa»?", vouchers);
  await button(page, "Seguir con «Inversión a plazo»").click();
  await answer(page, "¿Cuánto hay hoy en «Inversión a plazo»?", investment);
  await button(page, "Seguir con «Tarjeta Azul»").click();
  await answer(
    page,
    "¿Cuánto crédito disponible tienes hoy en «Tarjeta Azul»?",
    LIMIT_CENTS - debt,
  );
  await button(page, /^Cerrar /).click();
  await expect(page.getByRole("heading", { name: /quedó cerrado$/ })).toBeVisible();
  await expect(page.getByText("Tus 5 cuentas cuadran con el banco y el efectivo.")).toBeVisible();
  await button(page, "Listo").click();
  await expect(page.getByText(/está cerrado$/)).toBeVisible();
  await expect(page.getByText(/^Ya puedes cerrar/)).toHaveCount(0);

  await page.goto(`/movimientos/buscar?q=libro+para+regalar&mes=${month}`);
  await page.getByRole("listitem").filter({ hasText: "Libro para regalar" }).click();
  await button(page, "Borrar gasto").click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar gasto" }).click();
  await expect(page.getByText(/está cerrado, con todo lo anterior/)).toBeVisible();

  await page.goto("/cuentas");
  await start.click();
  await button(page, /^Reabrir /).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Reabrir / })
    .click();
  await expect(button(page, /^Cerrar /)).toBeVisible();
});
