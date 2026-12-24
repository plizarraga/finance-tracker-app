import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Account } from "contract";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, link, sheetButton, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildAccount } from "../test/account.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const CARD = buildAccount({ id: "1", name: "Tarjeta", kind: "credit", balanceCents: -843_000 });
const PAYROLL = buildAccount({ id: testId(102), name: "Nómina", balanceCents: 1_000_000 });
const CLOSED = buildAccount({ id: "3", name: "Cerrada", archived: true });
const ARCHIVE = `POST /accounts/${PAYROLL.id}/archive`;
const RESTORE = `POST /accounts/${PAYROLL.id}/restore`;

/** Abre Cuentas con esas cuentas. */
function openAccounts(accounts: () => Account[] | Response = () => [CARD, PAYROLL, CLOSED]) {
  const requests = stubApi({
    ...signedInApi({ accounts }),
    [ARCHIVE]: () => ({}),
    [RESTORE]: () => ({}),
    "/templates": () => ({ templates: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/movements/totals": () => ({ totals: [] }),
  });
  return { requests, router: openApp("/cuentas") };
}

const rowsIn = (section: string) =>
  within(screen.getByRole("region", { name: section }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

test("muestra el total y una fila por cuenta, con las de crédito aparte", async () => {
  openAccounts();

  expect(await screen.findByText("$1,570.00")).toBeTruthy();
  expect(rowsIn("Tu dinero")).toEqual(["NóminaCuenta de banco $10,000.00"]);
  expect(rowsIn("Tarjetas de crédito")).toEqual(["TarjetaTarjeta de crédito −$8,430.00"]);
});

test("la tarjeta lleva a su pantalla y dice hasta cuándo pagar si su corte tiene algo por pagar", async () => {
  openAccounts(() => [{ ...CARD, paymentDueDate: "2026-12-31" }]);

  const card = await link(/Tarjeta/);

  expect(card.textContent).toBe("TarjetaPaga a más tardar el 31 dic −$8,430.00");
  expect(card.getAttribute("href")).toBe("/cuentas/tarjetas/1");
});

test.each([
  ["si la fecha límite ya pasó, lo dice", "2026-12-21", "La fecha límite era el 21 dic"],
  ["el último día todavía pide pagar", "2026-12-22", "Paga a más tardar el 22 dic"],
])("%s", async (_title, paymentDueDate, text) => {
  openAccounts(() => [{ ...CARD, paymentDueDate }]);

  const card = await link(/Tarjeta/);

  expect(card.textContent).toBe(`Tarjeta${text} −$8,430.00`);
});

test("las demás abren una hoja que dice de qué tipo son y su saldo", async () => {
  openAccounts();

  await tap(/Nómina/);

  expect(
    await screen.findByRole("dialog", {
      name: "Nómina",
      description: "Cuenta de banco · $10,000.00",
    }),
  ).toBeTruthy();
});

test.each([
  ["Ver movimientos", "Movimientos"],
  ["Editar cuenta", "Nómina"],
])("en la hoja, «%s» lleva a «%s»", async (action, destination) => {
  openAccounts();
  await tap(/Nómina/);

  await tap(action);

  expect(await title(destination)).toBeTruthy();
});

test.each([
  ["Ver movimientos", "Movimientos"],
  ["Editar cuenta", "Nómina"],
])("volver de «%s» regresa a Cuentas, sin la hoja que lo abrió", async (action, destination) => {
  const { router } = openAccounts();
  await tap(/Nómina/);
  await tap(action);
  await title(destination);

  await act(() => router.navigate(-1));

  expect(await title("Cuentas")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(router.state.location.pathname).toBe("/cuentas");
});

test("«Ver movimientos» busca los de esa cuenta", async () => {
  const { router } = openAccounts();
  await tap(/Nómina/);

  await tap("Ver movimientos");

  expect(router.state.location).toMatchObject({
    pathname: "/movimientos/buscar",
    search: `?cuenta=${PAYROLL.id}`,
  });
});

test("desde su hoja se archiva al confirmar, una sola vez aunque se toque dos veces", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);

  await userEvent.dblClick(await sheetButton("¿Archivar «Nómina»?", "Archivar cuenta"));

  expect(await screen.findByText("Se archivó «Nómina»")).toBeTruthy();
  expect(requests.filter((one) => one === ARCHIVE)).toHaveLength(1);
});

test("«Deshacer» restaura la que se archivó", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);
  await userEvent.click(await sheetButton("¿Archivar «Nómina»?", "Archivar cuenta"));

  await tap("Deshacer");

  await waitFor(() => expect(requests).toContain(RESTORE));
});

test("«Cancelar» no la archiva y regresa a Cuentas", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);

  await tap("Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await title("Cuentas")).toBeTruthy();
  expect(requests).not.toContain(ARCHIVE);
});

test("una ya archivada que conserva saldo no se ofrece archivar", async () => {
  openAccounts(() => [{ ...PAYROLL, balanceCents: 500, archived: true }]);

  await tap(/Nómina/);

  expect(await button("Editar cuenta")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Archivar/ })).toBeNull();
});

test.each([
  ["Transferir", "Transferencia"],
  ["Nueva cuenta", "Nueva cuenta"],
])("«%s» abre «%s»", async (action, destination) => {
  openAccounts();

  await follow(action);

  expect(await title(destination)).toBeTruthy();
});

test("si falla, lo dice", async () => {
  openAccounts(() => fail());

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No se pudo.")]));
});

test("al reintentar con éxito aparecen las cuentas", async () => {
  let accounts: () => Account[] | Response = () => fail();
  openAccounts(() => accounts());
  await screen.findByRole("alert");
  accounts = () => [PAYROLL];

  await tap("Reintentar");

  expect(await button(/Nómina/)).toBeTruthy();
});

test("sin cuentas lo dice", async () => {
  openAccounts(() => []);

  expect(await screen.findByText("Aún no hay cuentas")).toBeTruthy();
});
