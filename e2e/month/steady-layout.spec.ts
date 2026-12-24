import { expect, type Page, test } from "@playwright/test";
import { settle } from "../support/settle.ts";

test.use({
  viewport: { width: 1440, height: 900 },
  isMobile: false,
  hasTouch: false,
  // Con una barra de desplazamiento que ocupa lugar, como con ratón: Playwright la esconde y en una Mac va encima.
  launchOptions: {
    ignoreDefaultArgs: ["--hide-scrollbars"],
    args: ["--disable-features=OverlayScrollbar"],
  },
});

const SCREENS = ["/mes", "/movimientos"];
const MONTH = "2025-09";
const TOTALS = /\/api\/v1\/movements\/totals\?/;
const MOVEMENTS = /\/api\/v1\/movements\?/;

const period = (page: Page) => page.getByRole("group", { name: "Periodo" });

async function boxOf(locator: ReturnType<typeof period>) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("No está a la vista");
  return box;
}

/** Dónde queda lo que no se debe mover: el periodo y las orillas del contenido. */
async function frameOf(page: Page) {
  const { x, width } = await boxOf(page.getByRole("main"));
  return { period: await boxOf(period(page)), content: { x, width } };
}

/** El monto grande es la primera cifra de la pantalla. */
const amountOf = (page: Page) => boxOf(page.getByText(/^\$[\d,]+\.\d\d$/).first());

async function openWithData(page: Page, screen: string) {
  await page.goto(`${screen}?mes=${MONTH}`);
  await expect(page.getByText(/^Gastaste .+ que tu promedio\.$|^\d+ gastos en /)).toBeVisible();
  await settle(page);
}

test("entre Mes y Movimientos, el monto, el periodo y las orillas no se mueven, haya datos o no", async ({
  page,
}) => {
  const seen: Record<string, object> = {};
  const look = async (name: string) => {
    seen[name] = { amount: await amountOf(page), ...(await frameOf(page)) };
  };
  for (const screen of SCREENS) {
    await openWithData(page, screen);
    await look(`${screen} con datos`);
  }
  await page.route(TOTALS, (route) => route.fulfill({ json: { totals: [] } }));
  await page.route(MOVEMENTS, (route) =>
    route.fulfill({ json: { movements: [], nextCursor: null } }),
  );
  for (const screen of SCREENS) {
    await page.goto(`${screen}?mes=${MONTH}`);
    await expect(page.getByText(/^Sin .+ en septiembre$/)).toBeVisible();
    await settle(page);
    await look(`${screen} vacío`);
  }

  const first = seen["/mes con datos"];
  expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((name) => [name, first])));
});

test("abrir una hoja no mueve lo de atrás", async ({ page }) => {
  await openWithData(page, "/mes");
  const closed = await frameOf(page);

  await page.getByRole("button", { name: "Septiembre de 2025" }).click();

  await expect(page.getByRole("dialog", { name: "Elige un mes" })).toBeVisible();
  await settle(page);
  expect(await frameOf(page)).toEqual(closed);
});

for (const screen of SCREENS) {
  test(`en ${screen}, el periodo no se mueve al cambiar de mes, al cargar ni si hay un error`, async ({
    page,
  }) => {
    await openWithData(page, screen);
    const settled = await frameOf(page);

    let fail = () => {};
    const failing = new Promise<void>((resolve) => (fail = resolve));
    await page.route(TOTALS, async (route) => {
      await failing;
      await route.fulfill({ status: 500, json: {} });
    });
    await page.getByRole("button", { name: "Mes anterior" }).click();
    await expect(period(page)).toContainText("Agosto de 2025");
    await settle(page);
    expect(await frameOf(page)).toEqual(settled);

    await page.goto(`${screen}?mes=${MONTH}`);
    await expect(page.getByText(/^(Cargando el mes|Buscando)$/)).toBeAttached();
    await settle(page);
    expect(await frameOf(page)).toEqual(settled);

    fail();
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await settle(page);
    expect(await frameOf(page)).toEqual(settled);
  });
}
