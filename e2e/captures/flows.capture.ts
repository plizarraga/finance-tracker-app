import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { formatCents, parseCents } from "contract";
import { button, CARD, CLOSING, heading, openCard } from "../support/screens.ts";
import { settle } from "../support/settle.ts";

/** Los tres flujos del lienzo, de corrido: cada paso sigue con los datos del anterior. */
const OUT = resolve(import.meta.dirname, "../.captures/flujos");
const SIZE = { width: 390, height: 844 };
const LIMIT_CENTS = 5_000_000;

type Step = { file: string; title: string; height: number; tap?: object; label?: string };

/** Guarda un paso y dónde se toca para llegar al siguiente. */
function recorder(page: Page, flow: string) {
  const steps: Step[] = [];
  mkdirSync(OUT, { recursive: true });
  return {
    step: async (title: string, next: Locator, label: string) => {
      await expect(next).toBeVisible();
      await expect(next).toBeEnabled();
      await settle(page);
      const height = await page.evaluate(() =>
        document.querySelector("dialog[open]") ? 0 : document.documentElement.scrollHeight,
      );
      const tall = Math.min(Math.max(height, SIZE.height), 1800);
      await page.setViewportSize({ ...SIZE, height: tall });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const file = `${flow}-${steps.length + 1}`;
      for (const theme of ["dark", "light"] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await settle(page);
        await page.screenshot({ path: `${OUT}/${file}-${theme}.png` });
      }
      const tap = (await next.boundingBox()) ?? undefined;
      steps.push({ file, title, height: tall, tap, label });
      writeFileSync(`${OUT}/${flow}.json`, JSON.stringify(steps, null, 1));
      await page.setViewportSize(SIZE);
    },
  };
}

const exact = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const cents = (text: string) =>
  parseCents((/[−-]?\$[\d,]+\.\d\d/.exec(text)?.[0] ?? "").replace("−", "-")) ?? 0;
const type = (page: Page, value: number) =>
  page.keyboard.type(formatCents(value).replaceAll(",", ""));

test.describe("flujos", () => {
  test.use({ deviceScaleFactor: 2 });
  test.setTimeout(90_000);

  test("registrar un gasto", async ({ page }) => {
    const { step } = recorder(page, "gasto");
    await page.goto("/registrar");
    const pantry = button(/^Despensa/)(page);
    await step("1. Registrar", pantry, "Despensa");
    await pantry.click();
    for (const key of ["8", "4", "5"]) await exact(page, key).click();
    await step("2. Capturar el monto", exact(page, "Guardar"), "Guardar");
    await exact(page, "Guardar").click();
    await step("3. Confirmación", exact(page, "Listo"), "Listo");
    await exact(page, "Listo").click();
    const movements = page.getByRole("link", { name: "Movimientos" });
    await step("4. De vuelta en Registrar", movements, "Movimientos");
    await movements.click();
    await step(
      "5. El gasto en Movimientos",
      button(/^Despensa/)(page)
        .or(page.getByRole("link", { name: /Despensa/ }))
        .first(),
      "Volver a empezar",
    );
  });

  test("pagar la tarjeta", async ({ page }) => {
    const { step } = recorder(page, "tarjeta");
    await page.goto(CARD.path);
    await step("1. Cuentas", CARD.ready(page), "Tarjeta Azul");
    await openCard(page);
    const compare = page.getByRole("link", { name: /^Comparar con/ });
    // El monto principal es lo que falta; el banco pide eso más lo que ya se pagó.
    const text = await page.getByRole("main").innerText();
    const asked = cents(text) + cents(/Pagaste \$[\d,.]+/.exec(text)?.[0] ?? "");
    await step("2. Tarjeta sin comparar", compare, "Comparar con Tarjeta Azul");
    await compare.click();
    await expect(button("Punto decimal")(page)).toBeVisible();
    await type(page, asked);
    await step("3. Lo que pide el banco", exact(page, "Guardar"), "Guardar");
    await exact(page, "Guardar").click();
    const paid = page.getByRole("link", { name: "Ya la pagué" });
    await step("4. Cuadra: lista para pagar", paid, "Ya la pagué");
    await paid.click();
    await expect(heading("¿Cuánto pagaste?")(page)).toBeVisible();
    await step("5. Registrar el pago", exact(page, "Guardar"), "Guardar");
    await exact(page, "Guardar").click();
    await expect(page.getByText(/Ya pagaste|Pagaste|No hay nada que pagar/).first()).toBeVisible();
    await step("6. Corte pagado", page.getByRole("link", { name: "Cuentas" }), "Cuentas");
  });

  test("cerrar el mes", async ({ page }) => {
    const { step } = recorder(page, "cierre");
    await page.goto(CLOSING.path);
    const balance = async (name: string) =>
      cents(await page.getByRole("listitem").filter({ hasText: name }).innerText());
    await expect(page.getByText(/^Ya puedes cerrar/)).toBeVisible();
    const payroll = await balance("Nómina");
    const cash = await balance("Efectivo");
    const vouchers = await balance("Vales de despensa");
    const investment = await balance("Inversión a plazo");
    const card = await page.getByRole("listitem").filter({ hasText: "Tarjeta Azul" }).innerText();
    const debt = cents(/Debes\s+\S+/.exec(card)?.[0] ?? "");
    const check = exact(page, "Comprobar");
    const answer = async (question: string, value: number) => {
      await expect(heading(question)(page)).toBeVisible();
      await expect(button("Punto decimal")(page)).toBeVisible();
      await type(page, value);
    };
    await step("1. Cuentas", CLOSING.ready(page), "Cerrar mes");
    await CLOSING.ready(page).click();
    await answer("¿Cuánto hay hoy en «Nómina»?", payroll);
    await step("2. Lo que hay en Nómina", check, "Comprobar");
    await check.click();
    const toCash = exact(page, "Seguir con «Efectivo»");
    await step("3. Nómina cuadra", toCash, "Seguir con «Efectivo»");
    await toCash.click();
    await answer("¿Cuánto efectivo tienes hoy?", cash + 5_700);
    await step("4. Lo que hay en efectivo", check, "Comprobar");
    await check.click();
    const erase = exact(page, "Sí, borrar uno");
    await step("5. No cuadra: una pista", erase, "Sí, borrar uno");
    await erase.click();
    await step("6. Pregunta antes de borrar", exact(page, "Borrar gasto"), "Borrar gasto");
    await exact(page, "Borrar gasto").click();
    const toVouchers = exact(page, "Seguir con «Vales de despensa»");
    await step("7. El efectivo ya cuadra", toVouchers, "Seguir (Vales e Inversión van igual)");
    await toVouchers.click();
    await answer("¿Cuánto hay hoy en «Vales de despensa»?", vouchers);
    await check.click();
    await exact(page, "Seguir con «Inversión a plazo»").click();
    await answer("¿Cuánto hay hoy en «Inversión a plazo»?", investment);
    await check.click();
    await exact(page, "Seguir con «Tarjeta Azul»").click();
    await answer("¿Cuánto crédito disponible tienes hoy en «Tarjeta Azul»?", LIMIT_CENTS - debt);
    await step("8. El crédito disponible", check, "Comprobar");
    await check.click();
    const close = button(/^Cerrar /)(page);
    await step("9. Las cinco cuadran", close, "Cerrar el mes");
    await close.click();
    await expect(page.getByRole("heading", { name: /quedó cerrado$/ })).toBeVisible();
    await step("10. Mes cerrado", exact(page, "Listo"), "Listo");
    await exact(page, "Listo").click();
    await expect(page.getByText(/está cerrado$/)).toBeVisible();
    await step("11. De vuelta en Cuentas", CLOSING.ready(page), "Volver a empezar");
  });
});
