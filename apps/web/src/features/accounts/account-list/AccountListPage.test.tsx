import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const PAYROLL = testId(102);
let accounts: () => unknown;
let requests: string[];
let paymentDueDate: string | null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") });
  paymentDueDate = null;
  accounts = () => ({
    accounts: [
      makeAccount("1", "Tarjeta", { kind: "credit", balanceCents: -843000, paymentDueDate }),
      makeAccount(PAYROLL, "Nómina", { balanceCents: 1000000 }),
      makeAccount("3", "Cerrada", { archived: true }),
    ],
  });
  requests = stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => accounts(),
    [`POST /accounts/${PAYROLL}/archive`]: () => ({}),
    [`POST /accounts/${PAYROLL}/restore`]: () => ({}),
    "/templates": () => ({ templates: [] }),
    "/categories": () => ({ categories: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/movements/totals": () => ({ totals: [] }),
  });
});

afterEach(() => void vi.useRealTimers());

const rowsIn = (title: string) =>
  within(screen.getByRole("region", { name: title }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

test("muestra el total y una fila por cuenta, con las de crédito aparte", async () => {
  openApp("/cuentas");
  await screen.findByText("$1,570.00");
  expect(rowsIn("Tu dinero")).toEqual(["NóminaCuenta de banco $10,000.00"]);
  expect(rowsIn("Tarjetas de crédito")).toEqual(["TarjetaTarjeta de crédito −$8,430.00"]);
});

test("la tarjeta se abre, y dice hasta cuándo pagar solo si su corte tiene algo por pagar", async () => {
  paymentDueDate = "2026-12-31";
  openApp("/cuentas");
  const card = await screen.findByRole("link", { name: /Tarjeta/ });
  expect(card.textContent).toBe("TarjetaPaga antes del 31 dic −$8,430.00");
  expect(card.getAttribute("href")).toBe("/cuentas/tarjetas/1");
});

test.each([
  ["Ver movimientos", "Buscar y sumar"],
  ["Editar cuenta", "Nómina"],
])(
  "las demás abren una hoja con su saldo; «%s» lleva a «%s» y volver regresa a Cuentas",
  async (action, title) => {
    const router = openApp("/cuentas");
    await userEvent.click(await screen.findByRole("button", { name: /Nómina/ }));
    const sheet = screen.getByRole("dialog", {
      name: "Nómina",
      description: "Cuenta de banco · $10,000.00",
    });
    await userEvent.click(within(sheet).getByRole("button", { name: action }));
    await screen.findByRole("heading", { level: 1, name: title });
    await act(() => router.navigate(-1));
    await screen.findByRole("heading", { level: 1, name: "Cuentas" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/cuentas");
  },
);

test("«Ver movimientos» busca los de esa cuenta", async () => {
  const router = openApp("/cuentas");
  await userEvent.click(await screen.findByRole("button", { name: /Nómina/ }));
  await userEvent.click(screen.getByRole("button", { name: "Ver movimientos" }));
  expect(router.state.location.pathname + router.state.location.search).toBe(
    `/movimientos/buscar?cuenta=${PAYROLL}`,
  );
});

test("desde su hoja se archiva al confirmar, una sola vez, y se puede deshacer", async () => {
  openApp("/cuentas");
  await userEvent.click(await screen.findByRole("button", { name: /Nómina/ }));
  await userEvent.click(screen.getByRole("button", { name: /^Archivar cuenta/ }));
  const sheet = within(await screen.findByRole("dialog", { name: "¿Archivar «Nómina»?" }));
  await userEvent.dblClick(sheet.getByRole("button", { name: "Archivar cuenta" }));
  await screen.findByText("Se archivó Nómina");
  await userEvent.click(screen.getByRole("button", { name: "Deshacer" }));
  await waitFor(() => expect(requests).toContain(`POST /accounts/${PAYROLL}/restore`));
  expect(requests.filter((one) => one === `POST /accounts/${PAYROLL}/archive`)).toHaveLength(1);
});

test("«Cancelar» no la archiva y regresa a Cuentas", async () => {
  openApp("/cuentas");
  await userEvent.click(await screen.findByRole("button", { name: /Nómina/ }));
  await userEvent.click(screen.getByRole("button", { name: /^Archivar cuenta/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  screen.getByRole("heading", { level: 1, name: "Cuentas" });
  expect(requests).not.toContain(`POST /accounts/${PAYROLL}/archive`);
});

test("una ya archivada que conserva saldo no se ofrece archivar", async () => {
  accounts = () => ({
    accounts: [makeAccount(PAYROLL, "Nómina", { balanceCents: 500, archived: true })],
  });
  openApp("/cuentas");
  await userEvent.click(await screen.findByRole("button", { name: /Nómina/ }));
  screen.getByRole("button", { name: "Editar cuenta" });
  expect(screen.queryByRole("button", { name: /^Archivar/ })).toBeNull();
});

test("«Transferir» abre la transferencia y «Nueva cuenta», su formulario", async () => {
  const { unmount } = openApp("/cuentas");
  await userEvent.click(await screen.findByRole("link", { name: "Transferir" }));
  await screen.findByRole("heading", { level: 1, name: "Transferencia" });
  unmount();
  openApp("/cuentas");
  await userEvent.click(await screen.findByRole("link", { name: "Nueva cuenta" }));
  await screen.findByRole("heading", { level: 1, name: "Nueva cuenta" });
});

test("si la fecha para pagar ya pasó, no pide pagar antes de ella; el último día todavía sí", async () => {
  paymentDueDate = "2026-12-21";
  const { unmount } = openApp("/cuentas");
  await screen.findByRole("link", { name: /La fecha para pagar era el 21 dic/ });
  unmount();
  paymentDueDate = "2026-12-22";
  openApp("/cuentas");
  await screen.findByRole("link", { name: /Paga antes del 22 dic/ });
});

test("si falla, lo dice y al reintentar aparece", async () => {
  const working = accounts;
  accounts = () => fail();
  openApp("/cuentas");
  await screen.findByRole("alert");
  accounts = working;
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Nómina");
});

test("sin cuentas lo dice", async () => {
  accounts = () => ({ accounts: [] });
  openApp("/cuentas");
  await screen.findByText("Aún no hay cuentas");
});
