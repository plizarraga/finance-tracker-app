import { expect, type Page, test } from "@playwright/test";
import { type Account, type Card, formatCents, localDate, parseCents } from "contract";
import { post, read, rememberData, stopWriting } from "../support/api.ts";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const row = (page: Page, label: string) => page.getByRole("listitem").filter({ hasText: label });

/** El corte de «Tarjeta Azul», y dónde está en la API. */
async function readStatement(page: Page) {
  const { accounts } = await read<{ accounts: Account[] }>(page, "/accounts");
  const id = accounts.find(({ name }) => name === "Tarjeta Azul")?.id;
  const card = await read<Card>(page, `/cards/${id}?today=${localDate(new Date())}`);
  const { date, movedPurchases } = card.currentStatement ?? { date: "", movedPurchases: [] };
  return { path: `/cards/${id}/statements/${date}`, moved: movedPurchases.map(({ id }) => id) };
}

/**
 * Deja la base como estaba, menos lo que pidió el banco: la API no lo borra. Por eso esta prueba no se puede repetir en
 * la misma base.
 */
let restore = async () => {};
test.beforeEach(async ({ page }) => {
  const restoreData = await rememberData(page);
  const before = await readStatement(page);
  restore = async () => {
    await stopWriting(page);
    const { path, moved } = await readStatement(page);
    const movementIds = moved.filter((id) => !before.moved.includes(id));
    if (movementIds.length > 0) await post(page, `${path}/purchases`, { movementIds, to: "own" });
    await restoreData();
  };
});
test.afterEach(() => restore());

test("compara el corte, pasa la compra en proceso, paga y lo deshace", async ({ page }) => {
  await page.goto("/cuentas");
  const cardLink = page.getByRole("link", { name: /^Tarjeta Azul/ });
  await expect(cardLink).toBeVisible();
  await expect(cardLink).not.toContainText("Paga a más tardar el");
  await cardLink.click();

  const asked = page.locator("p", { hasText: /^\$[\d,]+\.\d\d$/ });
  await expect(page.getByText(/^Es lo que registraste hasta el corte del 12/)).toBeVisible();
  const askedCents = parseCents(await asked.first().innerText()) ?? 0;

  // El banco no ha visto el taxi del día del corte, que costó $180.
  await page.getByRole("link", { name: "Comparar con «Tarjeta Azul»" }).click();
  await expect(button(page, "Punto decimal")).toBeVisible();
  await page.keyboard.type(formatCents(askedCents - 18_000));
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
  await expect(cardLink).toContainText("Paga a más tardar el");
  await cardLink.click();

  // La cuenta sale del pago anterior.
  await pay.click();
  await expect(button(page, /Nómina/)).toBeVisible();
  await button(page, "Guardar").click();
  await expect(page.getByText(/^Pago de Tarjeta Azul, .* guardado$/)).toBeVisible();
  await expect(page.getByText(/^Ya pagaste el corte del 12/)).toBeVisible();
  await expect(pay).toHaveCount(0);

  await button(page, "Deshacer").click();
  await expect(pay).toBeVisible();
  await expect(row(page, "Debes en total")).toHaveText(debt.replace(/\s+/g, " "));

  // El taxi se regresa y el corte vuelve a no cuadrar.
  await button(page, "Regresar Taxi de regreso a este corte").click();
  await expect(page.getByText(/^Pide \$180.00 menos/)).toBeVisible();
});
