import { screen, waitFor } from "@testing-library/react";
import type { Closing } from "contract";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildTotal } from "@/features/movements/test/total.factory";
import { alerts, button, follow, sheetButton, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { onDesktop } from "@/test/viewport";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const FOOD = buildCategory({ id: testId(201), name: "Comida" });
const HOME = buildCategory({ id: testId(202), name: "Casa" });
const SALARY = buildCategory({ id: testId(203), name: "Sueldo", kind: "income" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T12:00:00") });
  onDesktop();
});
afterEach(() => void vi.useRealTimers());

const spent = (key: string, cents: number) => buildTotal({ key, cents });
/** Lo que responde la API a cada suma, según el mes que se mira. */
const TOTALS: Record<string, unknown[]> = {
  "2026-12-01": [
    spent(FOOD.id, 300_000),
    spent(HOME.id, 500_000),
    buildTotal({ type: "income", key: SALARY.id, cents: 1_000_000, count: 1 }),
    buildTotal({ type: "adjustment", key: null, cents: -300, count: 1 }),
    buildTotal({ type: "transfer", key: null, cents: 777_700, count: 1 }),
  ],
  "2027-01-01": [spent(FOOD.id, 10_000)],
  // Los doce meses anteriores a diciembre y a enero.
  "2025-12-01": [spent(FOOD.id, 400_000), spent(HOME.id, 1_400_000)],
  "2026-01-01": [spent(FOOD.id, 700_000), spent(HOME.id, 1_900_000)],
};
const EVERY_MONTH = [spent("2026-10", 1_000_000), spent("2026-11", 800_000)];

type Options = { closings?: Pick<Closing, "month" | "closedAt">[]; totals?: Handler };

function monthApi({
  closings = [],
  totals = ({ groupBy, from = "" }) => ({
    totals: groupBy === "month" ? EVERY_MONTH : (TOTALS[from] ?? []),
  }),
}: Options = {}) {
  return stubApi({
    ...signedInApi({
      accounts: () => [buildAccount({ id: testId(101), name: "Nómina" })],
      categories: () => [FOOD, HOME, SALARY],
    }),
    "/closings": () => ({ closings }),
    "/movements/totals": totals,
    "/movements": () => ({ movements: [], nextCursor: null }),
  });
}

/** Cada par de la card de entradas: su nombre y su cifra. */
const figures = () =>
  Object.fromEntries(
    screen
      .getAllByRole("term")
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
  );
const categoryRows = async () => {
  await screen.findByRole("heading", { name: "Gastos por categoría" });
  return screen
    .getAllByRole("link", { name: /en promedio$/ })
    .map((link) => link.textContent?.replaceAll(" ", " "));
};

test("un mes terminado dice cuánto se gastó y lo compara con el promedio", async () => {
  monthApi();

  openApp("/mes?mes=2026-12");

  expect(await screen.findByText("$8,000.00")).toBeTruthy();
  expect(screen.getByText("Gastaste $1,000.00 menos que tu promedio.")).toBeTruthy();
  expect(await title("Diciembre de 2026")).toBeTruthy();
});

test("los ingresos y el balance no incluyen transferencias ni ajustes, que se dicen aparte", async () => {
  monthApi();

  openApp("/mes?mes=2026-12");
  const adjustments = await screen.findByText(/^Aparte hubo 1 ajuste por/);

  expect(figures()).toEqual({ Ingresos: "+$10,000.00", Balance: "$2,000.00" });
  expect(adjustments.textContent).toBe(
    "Aparte hubo 1 ajuste por −$3.00. No cuentan como gasto ni como ingreso.",
  );
});

test("las categorías van de mayor a menor, cada una con su promedio en los mismos meses", async () => {
  monthApi();

  openApp("/mes?mes=2026-12");

  expect(await categoryRows()).toEqual([
    "Casa $5,000.00 $7,000.00 en promedio",
    "Comida $3,000.00 $2,000.00 en promedio",
  ]);
});

test("sin mes en la dirección abre el actual, y no dice si va más o menos que el promedio", async () => {
  monthApi();

  openApp("/mes");

  expect(await title("Enero de 2027")).toBeTruthy();
  expect(await screen.findByText("Es lo que llevas gastado en enero.")).toBeTruthy();
  expect(screen.queryByText(/que tu promedio/)).toBeNull();
});

test("el mes siguiente al actual no se ofrece", async () => {
  monthApi();
  const router = openApp("/mes?mes=2027-01");

  await tap("Mes siguiente");

  expect((await button("Mes siguiente")).getAttribute("aria-disabled")).toBe("true");
  expect(router.state.location.search).toBe("?mes=2027-01");
});

test("cambiar de mes lo deja en la dirección y conserva el foco en la flecha", async () => {
  monthApi();
  const router = openApp("/mes");

  await tap("Mes anterior");

  expect(await title("Diciembre de 2026")).toBeTruthy();
  expect(router.state.location.search).toBe("?mes=2026-12");
  expect(document.activeElement).toBe(await button("Mes anterior"));
});

/** El título del panel que abre el nombre del mes. */
const PANEL = "Elige un mes";

test("tocar el nombre del mes deja elegir uno de otro año, y volver sale de Mes", async () => {
  monthApi();
  const router = openApp("/cuentas");
  await screen.findByRole("heading", { name: "Cuentas" });
  await router.navigate("/mes");
  await tap("Enero de 2027");
  await tapInSheet(PANEL, "Año anterior");

  await tapInSheet(PANEL, "Diciembre de 2026");

  expect(await title("Diciembre de 2026")).toBeTruthy();
  expect(router.state.location.search).toBe("?mes=2026-12");
  expect(screen.queryByRole("dialog")).toBeNull();
  await router.navigate(-1);
  expect(await title("Cuentas")).toBeTruthy();
});

test("cerrar el panel sin elegir deja el mes que estaba", async () => {
  monthApi();
  const router = openApp("/mes?mes=2026-12");
  await tap("Diciembre de 2026");
  await tapInSheet(PANEL, "Año anterior");

  await tap("Cerrar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(router.state.location.search).toBe("?mes=2026-12");
});

test("el panel no ofrece meses futuros ni un año completo", async () => {
  monthApi();
  openApp("/mes");

  await tap("Enero de 2027");

  expect(await sheetButton(PANEL, "Enero de 2027")).toHaveProperty("disabled", false);
  expect(await sheetButton(PANEL, "Febrero de 2027")).toHaveProperty("disabled", true);
  expect((await sheetButton(PANEL, "Año siguiente")).getAttribute("aria-disabled")).toBe("true");
  expect(screen.queryByRole("button", { name: /^Todo/ })).toBeNull();
});

test("el panel llega hasta 2024", async () => {
  monthApi();
  openApp("/mes?mes=2024-05");

  await tap("Mayo de 2024");

  expect((await sheetButton(PANEL, "Año anterior")).getAttribute("aria-disabled")).toBe("true");
  expect(await sheetButton(PANEL, "Enero de 2024")).toHaveProperty("disabled", false);
});

test("una categoría abre sus movimientos de ese mes, y volver regresa al mismo mes", async () => {
  const requests = monthApi();
  const router = openApp("/mes?mes=2026-12");
  await follow(/^Casa/);
  await waitFor(() =>
    expect(requests).toContainEqual(
      expect.stringMatching(`^/movements\\?categoryId=${HOME.id}&from=2026-12-01&to=2026-12-31`),
    ),
  );

  await router.navigate(-1);

  expect(await title("Diciembre de 2026")).toBeTruthy();
});

test("si falta cerrar el mes que se mira, lleva a su cierre", async () => {
  monthApi();

  openApp("/mes?mes=2026-12");

  const entry = await screen.findByRole("link", { name: /^Ya puedes cerrar diciembre/ });
  expect(entry.getAttribute("href")).toBe("/cuentas/cierre/2026-12");
});

test("con el mes cerrado no invita a cerrarlo", async () => {
  const closings = [{ month: "2026-12", closedAt: 1 }];
  const requests = monthApi({ closings });

  openApp("/mes?mes=2026-12");
  await categoryRows();
  await waitFor(() => expect(requests).toContain("/closings"));

  expect(screen.queryByRole("link", { name: /cerrar diciembre/ })).toBeNull();
});

test("sin meses anteriores lo dice, y las categorías van sin promedio", async () => {
  const totals: Handler = ({ groupBy }) => ({
    totals: groupBy === "month" ? [spent("2024-01", 100)] : [spent(FOOD.id, 100)],
  });
  monthApi({ totals });

  openApp("/mes?mes=2024-01");

  expect(
    await screen.findByText("Todavía no hay meses anteriores con gastos para comparar."),
  ).toBeTruthy();
  expect(screen.queryByText(/en promedio/)).toBeNull();
});

test("un mes vacío lo dice en vez de enseñar ingresos y balance en ceros", async () => {
  monthApi({ totals: () => ({ totals: [] }) });

  openApp("/mes?mes=2026-05");

  expect(await screen.findByText("Sin gastos ni ingresos en mayo")).toBeTruthy();
  expect(screen.queryByRole("term")).toBeNull();
});

test("mientras carga ya se puede cambiar de mes", async () => {
  const arriving = held({ totals: [] });
  monthApi({ totals: arriving.respond });

  openApp("/mes?mes=2026-12");

  expect(await screen.findByText("Cargando el mes")).toBeTruthy();
  expect(await button("Mes anterior")).toBeTruthy();
});

test("sin conexión lo dice, y al reintentar enseña el mes", async () => {
  const network = { totals: offline as Handler };
  monthApi({ totals: (...sent) => network.totals(...sent) });
  openApp("/mes?mes=2026-12");
  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
  network.totals = () => ({ totals: [spent(FOOD.id, 12_300)] });

  await tap("Reintentar");

  expect((await screen.findAllByText("$123.00")).length).toBeGreaterThan(0);
});

test("con la sesión vencida pide entrar otra vez", async () => {
  monthApi({ totals: () => fail(401, "Tu sesión terminó.", "unauthorized") });

  openApp("/mes");

  expect(await title("Inicia sesión")).toBeTruthy();
});

test("en el teléfono se abre igual, sin pestaña propia", async () => {
  vi.unstubAllGlobals();
  monthApi();

  openApp("/mes?mes=2026-12");

  expect(await title("Diciembre de 2026")).toBeTruthy();
  expect(screen.queryByRole("link", { current: "page" })).toBeNull();
});
