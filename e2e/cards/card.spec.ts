import { expect, type Page, test } from "@playwright/test";
import { formatCents, parseCents } from "contract";
import { withOwnUser } from "../support/own-user.ts";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const row = (page: Page, label: string) => page.getByRole("listitem").filter({ hasText: label });

withOwnUser();

test("compara el corte, pasa la compra en proceso, paga y lo deshace", async ({ page }) => {
  await page.goto("/cuentas");
  const cardLink = page.getByRole("link", { name: /^Tarjeta Azul/ });
  await expect(cardLink).toBeVisible();
  await cardLink.click();

  // Los datos de ejemplo ya traen un pago parcial: la tarjeta y Cuentas dicen lo que falta.
  const amount = page.locator("p", { hasText: /^\$[\d,]+\.\d\d$/ });
  await expect(
    page.getByText(/^Es lo que falta de lo que registraste hasta el corte del 12/),
  ).toBeVisible();
  const remainingCents = parseCents(await amount.first().innerText()) ?? 0;
  expect(remainingCents).toBeGreaterThan(18_000);
  const statement = await row(page, "Corte del 12").innerText();
  const paidCents = parseCents(/Pagaste \$([\d,.]+)/.exec(statement)?.[1] ?? "") ?? 0;
  const askedCents = remainingCents + paidCents;
  await page.goto("/cuentas");
  await expect(cardLink).toContainText(`$${formatCents(remainingCents)} Por pagar`);
  await cardLink.click();

  // El banco no ha visto el taxi del día del corte, que costó $180.
  await page.getByRole("link", { name: "Comparar con «Tarjeta Azul»" }).click();
  await expect(button(page, "Punto decimal")).toBeVisible();
  await page.keyboard.type(formatCents(askedCents - 18_000));

  // Cerrar el pago mínimo no lo pone; «Listo» sí, y lo tecleado del corte sigue ahí.
  const asksMinimum = page.getByRole("heading", { name: "¿Cuál es el pago mínimo?" });
  await button(page, "Pago mínimo").click();
  await expect(asksMinimum).toBeVisible();
  await page.keyboard.type("1");
  await button(page, "Cerrar").click();
  await button(page, "Pago mínimo").click();
  await expect(asksMinimum).toBeVisible();
  await page.keyboard.type("420");
  await button(page, "Listo").click();
  await expect(button(page, "Pago mínimo de $420.00")).toBeVisible();
  await expect(page.getByText(`$${formatCents(askedCents - 18_000)}`)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "«Tarjeta Azul» pide $180.00 menos" }),
  ).toBeVisible();
  await expect(button(page, /^Taxi de regreso/)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Con esto cuadra al centavo")).toBeVisible();
  await button(page, "Pasar al siguiente corte").click();

  const pay = page.getByRole("link", { name: "Ya la pagué" });
  await expect(pay).toBeVisible();
  await expect(button(page, "Regresar Taxi de regreso a este corte")).toBeVisible();
  const debt = await row(page, "Debes en total").innerText();
  await page.goto("/cuentas");
  await expect(cardLink).toContainText(`$${formatCents(remainingCents - 18_000)} Por pagar`);
  await cardLink.click();

  // La cuenta sale del pago anterior, y el nombre, de la plantilla que va a la tarjeta.
  await pay.click();
  await expect(button(page, /Nómina/)).toBeVisible();
  await button(page, "Guardar").click();
  await expect(page.getByText(/^Pago de la tarjeta, .* guardado$/)).toBeVisible();
  await expect(page.getByText(/^Ya pagaste el corte del 12/)).toBeVisible();
  await expect(pay).toHaveCount(0);

  await button(page, "Deshacer").click();
  await expect(pay).toBeVisible();
  await expect(row(page, "Debes en total")).toHaveText(debt.replace(/\s+/g, " "));

  // El taxi se regresa y el corte vuelve a no cuadrar.
  await button(page, "Regresar Taxi de regreso a este corte").click();
  await expect(page.getByText(/^Pide \$180.00 menos/)).toBeVisible();
});
