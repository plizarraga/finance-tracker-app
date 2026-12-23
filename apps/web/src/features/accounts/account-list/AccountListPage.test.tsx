import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

let accounts: () => unknown;
let paymentDueDate: string | null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") });
  paymentDueDate = null;
  accounts = () => ({
    accounts: [
      makeAccount("1", "Tarjeta", { kind: "credit", balanceCents: -843000, paymentDueDate }),
      makeAccount("2", "Nómina", { balanceCents: 1000000 }),
      makeAccount("3", "Cerrada", { archived: true }),
    ],
  });
  stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => accounts(),
  });
});

afterEach(() => void vi.useRealTimers());

test("muestra el total y una fila por cuenta, con la de crédito al final", async () => {
  openApp("/cuentas");
  await screen.findByText("Lo que tienes, ya sin lo que debes");
  expect(screen.getByText("$1,570.00")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    "Nómina$10,000.00",
    "Tarjeta −$8,430.00",
  ]);
});

test("la tarjeta se abre, y dice hasta cuándo pagar solo si su corte tiene algo por pagar", async () => {
  paymentDueDate = "2026-12-31";
  openApp("/cuentas");
  const card = await screen.findByRole("link", { name: /Tarjeta/ });
  expect(card.textContent).toBe("TarjetaPaga antes del 31 dic −$8,430.00");
  expect(card.getAttribute("href")).toBe("/cuentas/tarjetas/1");
  expect(screen.queryByRole("link", { name: /Nómina/ })).toBeNull();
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
